import { afterAll, expect, test, setSystemTime } from 'bun:test'
import { DEADLINE, MAX_TRACE, type Ask } from '../shared/rules'
import { RULES } from '../shared/tape'

const heard: Ask[] = []
/** What the server knows of the ranking; null while it cannot say. */
let ranking: { nick: string; ms: number }[] | null = null
let phase = 'open', pending = 0
let best: Record<string, number> = {}
/** Tickets given out with a name or a code, and whose they are: like the real server, a run is taken only from the one its ticket belongs to. */
let issue: string[] = []
const owner = new Map<string, string>()
let deaf = 0, slow = 0, release = () => {}
const held = new Promise<void>(done => { release = done })
const server = Bun.serve({
  port: 0,
  async fetch(req, srv) { await Bun.sleep(slow); return srv.upgrade(req) ? undefined : new Response('', { status: 400 }) },
  websocket: {
    async message(ws, raw) {
      const m = JSON.parse(String(raw)) as Ask
      if ((m.t === 'finish' && m.run === 'stuck') || (m.t === 'go' && deaf-- > 0)) return ws.close()
      heard.push(m)
      if (m.t === 'join' || m.t === 'link') {
        const linked = m.t === 'link'
        if (!linked) await held
        ws.send(JSON.stringify({ t: 'welcome', nick: linked ? '이어온이' : '먼저온이', token: '', code: linked ? '' : 'OLDOLDOL', best, next: issue.splice(0, 1).map(run => { owner.set(run, m.token ?? ''); return { t: 'ticket', run, mode: 'campus', hidden: [] } }), map: RULES, waiting: 0, boards: {}, phase: 'open', now: DEADLINE - 864e5 }))
        return ws.close()
      }
      if (m.t === 'start' && issue.length) { const run = issue.shift()!; owner.set(run, m.token); ws.send(JSON.stringify({ t: 'ticket', run, mode: 'campus', hidden: [] })); return ws.close() }
      if (m.t === 'boards' && ranking) { ws.send(JSON.stringify({ t: 'boards', map: RULES, waiting: pending, boards: { campus: ranking }, phase, now: DEADLINE - 864e5 })); return ws.close() }
      ws.send(JSON.stringify(m.t === 'finish' ? owner.has(m.run) && owner.get(m.run) !== m.token ? { t: 'nope', why: '시작 기록이 없는 판이에요.' } : { t: 'result', run: m.run, map: RULES, waiting: 0, boards: {}, phase: 'open', now: DEADLINE - 864e5, next: [], ms: 90_000, rank: 1, best: 90_000, saved: true, held: false } : { t: 'ok' }))
      ws.close()
    },
  },
})
// a page opened after the deadline reads otherwise, so these always run on the day before it
setSystemTime(new Date(DEADLINE - 864e5))
afterAll(() => { server.stop(true); setSystemTime() })
const box = new Map<string, string>()
Object.assign(globalThis, { location: { hostname: '127.0.0.1', origin: `http://127.0.0.1:${server.port}`, pathname: '/kimm-kart-test/' }, localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) } })
const net = await import('../src/net')

test('a run that gets no answer stays on the phone and the ones behind it still go out', async () => {
  net.token.set('me')
  for (const run of ['stuck', 'huge', 'second', 'third']) net.keep({ run, trace: run === 'huge' ? '0'.repeat(MAX_TRACE + 1) : '1,0,0;', mode: 'c1', worth: 0 })
  const done: string[] = [], refused: string[] = []
  await net.sendKept(r => done.push(r.run), run => refused.push(run), 0)
  expect([done, refused, net.unsent()]).toEqual([['second', 'third'], ['huge'], 1])
})

test('a run finished while another is on its way goes out right after it, even when the phone cannot store it', async () => {
  const done: string[] = [], first = net.sendKept(r => done.push(r.run), () => {}, 0), full = localStorage.setItem
  localStorage.setItem = () => { throw new Error('quota') }
  net.keep({ run: 'next', trace: '1,0,0;', mode: 'c1', worth: 0 })
  expect(await net.sendKept(() => {}, () => {}, 0)).toBe(false)
  expect(await first).toBe(true)
  localStorage.setItem = full
  expect([done, net.unsent()]).toEqual([['next'], 1])
})

test('a long stretch without signal never costs the best run of any mode', () => {
  net.slot('unsent').set('[]')
  net.keep({ run: 'best-hunt', trace: '', mode: 'hunt', worth: 500 })
  net.keep({ run: 'best-c1', trace: '', mode: 'c1', worth: -28_000 })
  for (let i = 0; i < 40; i++) net.keep({ run: `r${i}`, trace: '', mode: i % 2 ? 'c1' : 'hunt', worth: i % 2 ? -40_000 - i : i })
  const left = JSON.parse(box.get('kimm-treasure-unsent')!).map((k: { run: string }) => k.run)
  expect(left).toHaveLength(12)
  expect(left).toEqual(expect.arrayContaining(['best-hunt', 'best-c1']))
})

test('a damaged list of waiting runs does not stop the run that was just driven', () => {
  for (const bad of ['[{"run":"half', 'null', '{}']) { net.slot('unsent').set(bad); expect(net.unsent()).toBe(0) }
  net.keep({ run: 'fresh', trace: '', mode: 'c1', worth: 0 })
  expect(net.unsent()).toBe(1)
  net.slot('unsent').set('[]')
})

test('a device token is one the server accepts as its own', () => {
  expect(net.newToken()).toMatch(/^[\w-]{24}$/)
})

test('the start signal is repeated until the server hears it, dated from the real start', async () => {
  deaf = 1
  heard.length = 0
  const startedAt = performance.now() - 5000
  await net.signalStart('r1', startedAt)
  expect(heard).toHaveLength(1)
  expect(heard[0]).toMatchObject({ t: 'go', run: 'r1' })
  expect((heard[0] as Extract<Ask, { t: 'go' }>).ago).toBeGreaterThan(7000)
}, 15_000)

test('time spent opening the connection counts towards how long ago the run began', async () => {
  heard.length = 0
  slow = 400
  await net.signalStart('r2', performance.now() - 1000)
  slow = 0
  expect((heard[0] as Extract<Ask, { t: 'go' }>).ago).toBeGreaterThanOrEqual(1390)
})

test('a run still waiting when the browser goes on as someone else goes out under the one who drove it', async () => {
  net.slot('unsent').set('[]'); net.token.set('before')
  net.keep({ run: 'mine-then', trace: '1,0,0;', mode: 'c1', worth: 0 })
  net.token.set('after')
  net.keep({ run: 'mine-now', trace: '1,0,0;', mode: 'c1', worth: 0 })
  const from: [string, boolean][] = []
  await net.sendKept((r, mine) => from.push([r.run, mine]), () => {}, 0)
  expect(from).toEqual([['mine-then', false], ['mine-now', true]])
  expect(heard.flatMap(m => (m.t === 'finish' && m.run.startsWith('mine-') ? [m.token] : []))).toEqual(['before', 'after'])
})

test('an answer about the player before does not undo going on as someone else', async () => {
  const b = { textContent: '' }, el = { hidden: true, textContent: '', querySelector: () => b, replaceChildren() {}, append() {} }, was = { hidden: true, textContent: '' }
  Object.assign(globalThis, { document: { getElementById: (id: string) => (id === 'before' ? was : el), createElement: () => ({ append() {} }) } })
  net.slot('unsent').set('[]')
  net.slot('code').set('MINEMINE'); net.slot('nick').set('원래이')
  const { Records } = await import('../src/kart/records'), r = new Records('campus', () => {}), early = r.join('먼저온이', true)
  expect(r.leaving('mine mine')).toBeNull()
  expect(r.leaving('newc 0de2')).toEqual({ nick: '원래이', code: 'MINE MINE' })
  expect(await r.link('newc 0de2')).toBe('')
  // the code left behind can still prove a win
  expect(was).toEqual({ hidden: false, textContent: '전에 쓰던 코드: 원래이 MINE MINE' })
  release()
  await early
  expect([r.name, b.textContent, net.slot('code').get()]).toEqual(['이어온이', 'NEWC 0DE2', 'NEWC0DE2'])
  Reflect.deleteProperty(globalThis, 'document')
})

test('a run belongs to whoever set off, even when a code is typed before it ends', async () => {
  net.slot('unsent').set('[]'); net.token.set('later')
  net.keep({ run: 'mine-midway', trace: '1,0,0;', mode: 'c1', worth: 0, token: 'earlier' })
  await net.sendKept(() => {}, () => {}, 0)
  expect(heard.flatMap(m => (m.t === 'finish' && m.run === 'mine-midway' ? [m.token] : []))).toEqual(['earlier'])
})

test('a ranking nobody has sent yet is not called empty, and the way to the next one above is known from it', async () => {
  const lines: string[] = [], text = (): object => ({ append() {}, set textContent(v: string) { lines.push(v) } })
  const box = { replaceChildren: () => {}, querySelector: text, hidden: false, after() {}, classList: { add() {}, toggle() {}, contains: () => false }, textContent: '' }
  Object.assign(globalThis, { document: { getElementById: () => box, createElement: text } })
  const { Records } = await import('../src/kart/records'), last = () => lines.at(-1)
  net.slot('code').set('KNOWNYET')
  expect(new Records('campus', () => {}).sure).toBe(false)
  net.slot('code').set('')
  const r = new Records('campus', () => {})
  expect(last()).toContain('받는 중')
  await r.poll()
  expect(last()).toContain('못 받았어요')
  ranking = []
  await r.poll()
  expect(last()).toContain('아직 기록이 없어요')
  ranking = [{ nick: '첫째', ms: 80_000 }, { nick: '이어온이', ms: 81_250 }]
  await r.poll()
  expect(r.ahead).toBe('')
  await r.link('ABCDEFGH')
  await r.poll()
  expect([r.name, r.ahead]).toEqual(['이어온이', '1.25'])
  // beyond the twentieth nobody is on the board, and this browser has driven nothing itself
  const board = ranking; ranking = [board[0]]; best = { campus: 140_000 }
  await r.link('ABCDEFGH'); await r.poll()
  expect([r.place, r.best, r.sure]).toEqual([0, 140_000, true])
  r.fresh()
  expect([r.best, r.sure]).toEqual([0, true])
  ranking = board; best = {}
  await r.link('ABCDEFGH'); await r.poll()
  ranking = [ranking[0], { ...ranking[1], ms: 80_000 }]
  await r.poll()
  expect(r.ahead).toBe('')
  ranking = [ranking[1], ranking[0]]
  await r.poll()
  expect(r.ahead).toBe('')
  Reflect.deleteProperty(globalThis, 'document')
})

test('a run is taken whichever tab it was driven in, also when another tab has gone on as someone else before the start', async () => {
  const el = (): object => ({ append() {}, replaceChildren() {}, after() {}, classList: { add() {}, toggle() {}, contains: () => false }, querySelector: el, hidden: false, textContent: '' })
  Object.assign(globalThis, { document: { getElementById: el, createElement: el } })
  release(); net.slot('unsent').set('[]'); net.token.set('A'.repeat(24))
  const { Records } = await import('../src/kart/records')
  issue = ['of-the-first', 'of-the-second', 'again-of-the-first']
  const here = new Records('campus', () => {}), there = new Records('campus', () => {}), told: unknown[] = []
  expect(await here.join('먼저온이')).toBe('')
  expect(await there.link('SOMEONEE')).toBe('')
  const drive = (tab: InstanceType<typeof Records>, name: string) => new Promise<void>(done => { const run = tab.start(name, 'campus', performance.now())!; tab.finish(run, 'campus', '1,0,0;', 90_000, o => { told.push([run, typeof o === 'string' ? o : o.saved]); done() }) })
  await drive(here, '먼저온이')
  await drive(there, '이어온이')
  expect(told).toEqual([['of-the-first', true], ['of-the-second', true]])
  // the next run in the first tab is still the first player's
  await drive(here, '먼저온이')
  expect([told.at(-1), owner.get('again-of-the-first')]).toEqual([['again-of-the-first', true], 'A'.repeat(24)])
  expect(net.unsent()).toBe(0)
  Reflect.deleteProperty(globalThis, 'document')
})

test('someone else on the same phone gets a name and a code of their own, and the ones before are kept', async () => {
  const el = (): object => ({ append() {}, replaceChildren() {}, after() {}, classList: { add() {}, toggle() {}, contains: () => false }, querySelector: el, hidden: false, textContent: '' })
  Object.assign(globalThis, { document: { getElementById: el, createElement: el } })
  release(); issue = []; net.slot('unsent').set('[]'); net.slot('codes-before').set(''); net.slot('code').set('MINEMINE'); net.slot('nick').set('주인'); net.token.set('M'.repeat(24))
  const { Records } = await import('../src/kart/records'), r = new Records('campus', () => {})
  expect([r.owner, r.code]).toEqual(['주인', 'MINEMINE'])
  r.fresh()
  expect([r.owner, r.code, net.token.get() === 'M'.repeat(24)]).toEqual(['', '', false])
  expect(JSON.parse(net.slot('codes-before').get())).toEqual([{ nick: '주인', code: 'MINEMINE' }])
  // the owner takes the phone back: the code is still at hand
  expect([r.codeOf('주인'), r.codeOf('남')]).toEqual(['MINEMINE', ''])
  Reflect.deleteProperty(globalThis, 'document')
})

test('of a long board the first three and those around me are shown, and my last known place when I am not on it', async () => {
  type El = { tag: string; className: string; textContent: string; kids: El[]; hidden: boolean; after: () => void; classList: object; append: (...k: El[]) => void; replaceChildren: (...k: El[]) => void; querySelector: () => El }
  const make = (tag = ''): El => { const e: El = { tag, className: '', textContent: '', kids: [], hidden: false, after() {}, classList: { add() {}, toggle() {}, contains: () => false }, append: (...k) => { e.kids.push(...k) }, replaceChildren: (...k) => { e.kids = k }, querySelector: () => make() }; return e }
  const byId = new Map<string, El>(), get = (id: string) => byId.get(id) ?? byId.set(id, make()).get(id)!
  Object.assign(globalThis, { document: { getElementById: get, createElement: make } })
  const text = (e: El): string => e.textContent + e.kids.map(text).join(' '), shown = () => get('board').kids.map(k => (k.className === 'gap' ? '⋯' : text(k).split('위')[0].trim()))
  net.slot('unsent').set('[]'); net.slot('code').set('MINEMINE'); net.slot('nick').set('나는열째'); net.slot('places').set(''); net.slot('board').set('')
  ranking = Array.from({ length: 20 }, (_, i) => ({ nick: i === 9 ? '나는열째' : `사람${i}`, ms: 80_000 + i * 1000 }))
  const { Records } = await import('../src/kart/records'), r = new Records('campus', () => {})
  await r.poll()
  expect(shown()).toEqual(['1', '2', '3', '⋯', '9', '10', '11'])
  // three dots in place of a single one would hide a name and save no room
  net.slot('nick').set('사람5'); await r.poll()
  expect(shown()).toEqual(['1', '2', '3', '4', '5', '6', '7'])
  net.slot('nick').set('나는열째'); await r.poll()
  r.toggle()
  expect(shown()).toHaveLength(20)
  r.toggle(); net.slot('nick').set('스무째밖'); net.slot('places').set(JSON.stringify({ MINEMINE: { map: RULES, rank: 87, ms: 140_000 } }))
  await r.poll()
  expect(shown()).toEqual(['1', '2', '3', '4', '5', '⋯', '87'])
  // fifteenth once, and twenty others have gone past since
  net.slot('places').set(JSON.stringify({ MINEMINE: { map: RULES, rank: 15, ms: 140_000 } }))
  await r.poll()
  expect(shown()).toEqual(['1', '2', '3', '4', '5'])
  expect(get('aim').textContent).toMatch(/지금 20위 밖 \(전에는 15위\)/)
  expect([r.known, r.size, r.place, r.best]).toEqual([true, 20, 15, 140_000])
  // on the board it is the board's own time, also for a browser that has driven nothing itself
  net.slot('nick').set('나는열째')
  expect([r.place, r.best]).toEqual([10, 89_000])
  Reflect.deleteProperty(globalThis, 'document')
})

test('after the contest the page says it is over, and tells the first three what is left to do', async () => {
  type Bit = { textContent: string; hidden: boolean }
  const made = new Map<string, Bit>(), classes = new Set<string>()
  let under = ''
  const el = (id = ''): object => ({ append() {}, replaceChildren() {}, after: (o: unknown) => { if (o === made.get('mycode')) under = id }, classList: { add: (c: string) => classes.add(c), toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c) }, contains: (c: string) => classes.has(c) }, querySelector: () => el(), hidden: false, textContent: '' }), get = (id: string) => made.get(id) ?? made.set(id, el(id) as Bit).get(id)!
  Object.assign(globalThis, { document: { getElementById: get, createElement: el } })
  net.slot('unsent').set('[]'); net.slot('code').set('MINEMINE'); net.slot('places').set(''); net.slot('board').set('')
  ranking = Array.from({ length: 12 }, (_, i) => ({ nick: `사람${i + 1}`, ms: 80_000 + i * 1000 }))
  const { Records } = await import('../src/kart/records'), said = async (nick: string, state: string, open = 0) => { phase = state; pending = open; net.slot('nick').set(nick); const r = new Records('campus', () => {}); await r.poll(); won = r.won; return get('aim').textContent }
  let won = false
  expect(await said('사람2', 'final')).toMatch(/최종 2위.*1월 7일까지 확인 코드/)
  expect([won, under, classes.has('won')]).toEqual([true, 'how', true])
  expect(await said('사람12', 'final')).toMatch(/최종 12위예요.*안 올라가요/)
  // a friend who used this phone before came third
  net.slot('codes-before').set(JSON.stringify([{ nick: '사람3', code: 'FRNDCODE' }]))
  expect(await said('사람12', 'final')).toMatch(/사람3도 최종 3위예요.*FRND CODE/)
  net.slot('codes-before').set('')
  // while late runs are still looked at, nobody is told a final place
  expect(await said('사람2', 'final', 1)).not.toContain('최종')
  expect([won, under, classes.has('won')]).toEqual([false, 'prize', false])
  // the result of one's own run is still on the screen when all is settled
  classes.add('done'); get('how').hidden = true
  expect(await said('사람2', 'settling')).toContain('마감됐어요')
  expect(get('how').hidden).toBe(true)
  expect(await said('사람2', 'final')).toContain('최종 2위')
  expect(get('how').hidden).toBe(false)
  classes.delete('done')
  expect(await said('사람2', 'settling')).toContain('마감됐어요')
  // third once, overtaken or thrown out since: the place this phone remembers is no final place
  net.slot('places').set(JSON.stringify({ MINEMINE: { map: RULES, rank: 3, ms: 82_000 } }))
  const gone = await said('옛셋째', 'final')
  expect(gone).toContain('대회가 끝났어요')
  expect(gone).not.toMatch(/최종|확인 코드/)
  ranking = Array.from({ length: 20 }, (_, i) => ({ nick: `사람${i + 1}`, ms: 80_000 + i * 1000 }))
  expect(await said('옛셋째', 'final')).not.toMatch(/최종|확인 코드/)
  // a phone whose clock runs ahead does not end the contest by itself
  phase = 'open'; pending = 0; net.slot('places').set(''); setSystemTime(new Date(DEADLINE + 60_000)); made.clear()
  const fast = new Records('campus', () => {})
  expect(get('aim').textContent + get('due').textContent).not.toMatch(/마감됐|늦게 오는|남았어요/)
  await fast.poll()
  expect(get('aim').textContent).not.toContain('마감')
  setSystemTime(new Date(DEADLINE - 864e5))
  Reflect.deleteProperty(globalThis, 'document')
})
