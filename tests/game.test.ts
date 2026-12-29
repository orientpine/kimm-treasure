import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { campus, doorOf, yardAt, type Pt } from '../shared/campus'
import { blocked, cleanNick, GRACE_MS, HUNT_MS, KINDS, MAP, MAX_AGO_MS, MAX_RUN_MS, MAX_TRACE, SPEED, type Answer, type Result, type Ticket, type Welcome } from '../shared/rules'
import { readTrace, record, Run, seal, Trace, unseal } from '../shared/run'
import { Game } from '../server/game'
import { Hunt } from '../server/hunt'
import { loadSpots, readSpots, rollSpots } from '../server/spots'
import { Store } from '../server/store'
import { throughThinWall } from '../server/thin'
import { route } from '../tools/route'

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
const spots = rollSpots(seeded(7))

const setup = (deadline = 1e9) => {
  let now = 1000
  const store = new Store(':memory:'), game = new Game(store, new Hunt(spots), deadline, () => now)
  return { store, game, skip: (ms: number) => { now += ms }, join: (nick: string, token?: string) => game.answer({ t: 'join', nick, token }) as Welcome }
}
const start = (game: Game, token: string, mode: string) => game.answer({ t: 'start', token, mode }) as Ticket
const why = (a: Answer) => (a.t === 'nope' ? a.why : a.t)

/** Runs waypoints at a given speed, ten samples a second, and stands still for the rest of a hunt. */
const drive = (from: Pt, legs: Pt[], { speed = SPEED, until = 0 } = {}) => {
  const trace = new Trace(from)
  let [x, z] = from, t = 0
  for (const [tx, tz] of legs) while (Math.hypot(tx - x, tz - z) > 0.02) {
    const d = Math.hypot(tx - x, tz - z), s = Math.min(1, (speed * 0.1) / d)
    x += (tx - x) * s; z += (tz - z) * s; t += 100 * Math.min(1, d / (speed * 0.1))
    trace.add(t, x, z)
  }
  while (t < until) { t += 1000; trace.add(t, x, z) }
  return { text: trace.text, t }
}
const legsOf = (stops: string[]) => stops.slice(1).flatMap((s, i) => route(doorOf(stops[i]), doorOf(s)))

test('every course can be run, is timed by the replay and lands on both boards', () => {
  const { game, join, skip } = setup()
  const { token } = join('첫주자')
  for (const c of campus.courses) {
    const { run } = start(game, token, c.id), d = drive(doorOf(c.stops[0]), legsOf(c.stops))
    skip(d.t)
    const r = game.answer({ t: 'finish', token, run, trace: d.text }) as Result
    expect(r).toMatchObject({ t: 'result', mode: c.id, saved: true, rank: 1 })
    expect(r.ms).toBeGreaterThan(d.t - 2000)
    expect(r.ms / 1000).toBeGreaterThan((c.length * 0.85) / SPEED)
    expect(r.score).toBeLessThan(1000)
  }
  const { boards } = game.standing()
  expect(boards.total[0].score).toBe(campus.courses.reduce((n, c) => n + boards[c.id][0].score, 0))
})

test('forged traces are refused: skipped stop, overspeed, walls, more time than has passed', () => {
  const { game, join, skip } = setup()
  const { token } = join('꼼수왕'), [a, b, c] = campus.courses[0].stops
  const send = (legs: Pt[], o = {}, wait = 120_000) => { const { run } = start(game, token, 'c1'); skip(wait); return why(game.answer({ t: 'finish', token, run, trace: drive(doorOf(a), legs, o).text })) }
  expect(send(route(doorOf(a), doorOf(c)))).toContain('끝까지')
  expect(send(legsOf([a, b, c]), { speed: SPEED * 1.3 })).toContain('움직임')
  expect(send([doorOf(b), doorOf(c)])).toContain('움직임')
  expect(send(legsOf([a, b, c]), {}, 5000)).toContain('시간')
  expect(send(legsOf([a, b, c]))).toBe('result')
  expect(why(game.answer({ t: 'finish', token, run: 'nope', trace: '' }))).toContain('시작 기록')
})

test('a step the phone itself refused never reaches the server', () => {
  const { game, join, skip } = setup(), me = join('벽박치기'), c = campus.courses[0], from = doorOf(c.stops[0])
  const trace = new Trace(from), run = new Run('c1'), refused: string[] = []
  let [x, z] = from, t = 0
  for (const [tx, tz] of legsOf(c.stops)) while (!run.done && Math.hypot(tx - x, tz - z) > 0.02) {
    const d = Math.hypot(tx - x, tz - z), s = Math.min(1, (SPEED * 0.1) / d)
    if (t && Math.round(t / 100) % 40 === 0) for (const e of record(run, trace, t + 1, x + 60, z)) refused.push(e.t)
    x += (tx - x) * s; z += (tz - z) * s; t += 100
    record(run, trace, t, x, z)
  }
  expect(refused.length).toBeGreaterThan(3)
  expect(new Set(refused)).toEqual(new Set(['cheat']))
  skip(t)
  expect(game.answer({ t: 'finish', token: me.token, run: me.next.find(n => n.mode === 'c1')!.run, trace: trace.text })).toMatchObject({ t: 'result', ms: run.ms, saved: true })
})

test('the longest run allowed still fits in one upload, and anything longer is refused for good', () => {
  const { game, join, skip } = setup(), me = join('느긋이'), stops = campus.courses[0].stops, legs = legsOf(stops)
  const wander = (total: number) => {
    const trace = new Trace(doorOf(stops[0]))
    let t = 0
    for (; t < total - 60_000; t += 100) trace.add(t, doorOf(stops[0])[0] + (t % 200 ? 0.35 : -0.35), doorOf(stops[0])[1])
    let [x, z] = doorOf(stops[0])
    for (const [tx, tz] of legs) while (Math.hypot(tx - x, tz - z) > 0.02) { const d = Math.hypot(tx - x, tz - z), s = Math.min(1, 0.85 / d); x += (tx - x) * s; z += (tz - z) * s; trace.add(t += 100, x, z) }
    return trace.text
  }
  skip(MAX_RUN_MS * 3)
  const send = (trace: string, run = start(game, me.token, 'c1').run, wait = MAX_RUN_MS * 2) => { skip(wait); return [game.answer({ t: 'finish', token: me.token, run, trace }), run] as const }
  const fits = wander(MAX_RUN_MS)
  expect(fits.length).toBeLessThan(MAX_TRACE)
  expect(send(fits)[0]).toMatchObject({ t: 'result', saved: true })
  const [long, run] = send(wander(MAX_RUN_MS + 90_000))
  expect(why(long)).toContain('시간')
  expect(why(send(fits, run)[0])).toContain('이미')
  expect(why(send('0,0,0;'.repeat(MAX_TRACE / 6 + 1))[0])).toContain('너무 길어')
})

test('a start signal delayed by the network does not cost an honest run', () => {
  const { game, join, skip } = setup(), me = join('먼데서'), stops = campus.courses[0].stops, d = drive(doorOf(stops[0]), legsOf(stops))
  const { run } = me.next.find(t => t.mode === 'c1')!
  skip(3000 + 1500)
  game.answer({ t: 'go', run, ago: 0 })
  skip(d.t - 1500)
  expect(game.answer({ t: 'finish', token: me.token, run, trace: d.text })).toMatchObject({ t: 'result', saved: true })
})

test('a ticket belongs to its player and a repeated upload is counted once', () => {
  const { store, game, join, skip } = setup()
  const me = join('나'.repeat(2)), other = join('남남'), stops = campus.courses[0].stops
  const { run } = start(game, me.token, 'c1'), d = drive(doorOf(stops[0]), legsOf(stops))
  skip(d.t)
  expect(why(game.answer({ t: 'finish', token: other.token, run, trace: d.text }))).toContain('시작 기록')
  const first = game.answer({ t: 'finish', token: me.token, run, trace: d.text }) as Result
  skip(60_000)
  expect(game.answer({ t: 'finish', token: me.token, run, trace: 'garbage' })).toMatchObject({ t: 'result', ms: first.ms, rank: 1 })
  expect(store.winners()).toMatchObject([{ nick: '나나', bestRuns: 'c1:출발 신호 없음' }])
})

test('treasure opens only nearby and the server scores exactly what the player saw', () => {
  const { game, join, skip } = setup()
  const { token } = join('보물왕'), { run, hidden } = start(game, token, 'hunt')
  expect(Object.keys(hidden)).toHaveLength(36)
  const all = unseal(run, hidden, 0, 0, 2000)
  expect(all.reduce((n, i) => n + [10, 30, 60, 200][i.kind], 0)).toBe(1000)
  const it = all.toSorted((p, q) => Math.hypot(p.x - campus.gate[0], p.z - campus.gate[1]) - Math.hypot(q.x - campus.gate[0], q.z - campus.gate[1]))[0]
  expect(unseal(run, hidden, it.x + 30, it.z, 20).some(i => i.id === it.id)).toBe(false)
  expect(unseal(run, hidden, it.x + 10, it.z, 20).some(i => i.id === it.id)).toBe(true)
  const d = drive(campus.gate, route(campus.gate, [it.x, it.z]), { until: HUNT_MS }), mine = new Run('hunt', all)
  let t = 0, [x, z] = campus.gate.map(v => Math.round(v * 100))
  for (const s of d.text.split(';').filter(Boolean)) { const [a, b, c] = s.split(',').map(Number); mine.step((t += a), (x += b) / 100, (z += c) / 100) }
  skip(d.t)
  expect(mine.found).toBeGreaterThan(0)
  expect(game.answer({ t: 'finish', token, run, trace: d.text })).toMatchObject({ t: 'result', score: mine.score, found: mine.found, rank: 1 })
})

test('the deadline: no new starts, a run proven to end in time may arrive during the grace, then the order is final', () => {
  const DEADLINE = 200_000, { store, game, join, skip } = setup(DEADLINE), stops = campus.courses[0].stops, d = drive(doorOf(stops[0]), legsOf(stops))
  const [inTime, over, unproven, tooLate] = ['제시간', '막판이', '증거없', '지각생'].map(n => { const w = join(n); return { token: w.token, run: w.next.find(t => t.mode === 'c1')!.run } })
  const go = (p: { run: string }, ago: number) => game.answer({ t: 'go', run: p.run, ago }), finish = (p: { token: string; run: string }) => game.answer({ t: 'finish', ...p, trace: d.text })
  const silent = join('신호없음'), stale = join('뒤늦은신호')
  const late = (w: Welcome) => ({ token: w.token, run: w.next.find(t => t.mode === 'c1')!.run })
  skip(DEADLINE - 1000 - 50_000)
  go(inTime, 1000); go(tooLate, 1000); go(late(stale), MAX_AGO_MS + 1)
  skip(45_000)
  go(over, 0)
  skip(5_000)
  expect(why(game.answer({ t: 'start', token: inTime.token, mode: 'c1' }))).toContain('끝났어요')
  expect(join('늦은이').next).toEqual([])
  expect(game.standing().phase).toBe('settling')
  skip(60_000)
  expect(finish(inTime)).toMatchObject({ saved: true, rank: 1, next: [] })
  expect(finish(over)).toMatchObject({ saved: false })
  go(late(silent), 0)
  skip(1000)
  for (const p of [unproven, late(silent), late(stale)]) expect(finish(p)).toMatchObject({ saved: false, held: true, rank: 0 })
  expect(finish(over)).toMatchObject({ held: false })
  expect(store.held().map(h => h.nick)).toEqual(['증거없', '신호없음', '뒤늦은신호'])
  expect(store.held()[0].ms).toBe((finish(inTime) as Result).ms)
  expect([store.decide(unproven.run, true), store.decide(unproven.run, true), store.decide(late(silent).run, false)]).toEqual([true, false, true])
  expect(finish(unproven)).toMatchObject({ saved: true, held: false, rank: 2 })
  expect(store.held().map(h => h.nick)).toEqual(['뒤늦은신호'])
  skip(GRACE_MS)
  expect(finish(tooLate)).toMatchObject({ saved: false, held: false })
  expect(game.standing()).toMatchObject({ phase: 'final', waiting: 1 })
  store.decide(late(stale).run, false)
  skip(5000)
  expect(game.standing()).toMatchObject({ phase: 'final', waiting: 0, boards: { c1: [{ nick: '제시간' }, { nick: '증거없' }] } })
})

test('each answer carries the next ticket and the start signal fixes the real pace', () => {
  const { store, game, join, skip } = setup(), me = join('느림보'), stops = campus.courses[0].stops, d = drive(doorOf(stops[0]), legsOf(stops))
  expect(me.next.map(t => t.mode)).toEqual(['hunt', ...campus.courses.map(c => c.id)])
  const { run } = me.next.find(t => t.mode === 'c1')!
  skip(600_000)
  game.answer({ t: 'go', run, ago: 0 })
  skip(d.t + 40_000)
  const r = game.answer({ t: 'finish', token: me.token, run, trace: d.text }) as Result
  expect(r).toMatchObject({ saved: true, next: [{ mode: 'c1' }] })
  expect(r.next[0].run).not.toBe(run)
  expect(store.winners()[0].bestRuns).toMatch(/^c1:4[0-3]초$/)
})

test('a start signal that crawled in never makes an in-time run worse off than no signal at all', () => {
  const DEADLINE = 200_000, stops = campus.courses[0].stops, d = drive(doorOf(stops[0]), legsOf(stops)), replay = new Run('c1')
  for (const s of readTrace(d.text, doorOf(stops[0]))) replay.step(...s)
  const outcome = (delay: number, finishAfter: number, ago = 0) => {
    const { game, join, skip } = setup(DEADLINE), me = join('느린길'), { run } = me.next.find(t => t.mode === 'c1')!, { ms } = replay
    skip(DEADLINE - 1000 + finishAfter - ms + delay + ago)
    game.answer({ t: 'go', run, ago })
    skip(ms - delay - ago + 5000)
    const r = game.answer({ t: 'finish', token: me.token, run, trace: d.text }) as Result
    return r.saved ? 'saved' : r.held ? 'held' : 'over'
  }
  expect([outcome(500, -1000), outcome(2000, -1000), outcome(9000, -1000)]).toEqual(['saved', 'held', 'held'])
  expect(outcome(0, -1000, 20_000)).toBe('held')
  expect([outcome(0, 0), outcome(0, 1500), outcome(0, 13_000)]).toEqual(['saved', 'held', 'over'])
})

test('a ticket from another map or another set of spots is turned away instead of being judged wrongly', () => {
  let now = 1000
  const store = new Store(':memory:'), before = new Game(store, new Hunt(spots), 1e9, () => now), me = before.answer({ t: 'join', nick: '옛지도' }) as Welcome, stops = campus.courses[0].stops
  const { run } = me.next.find(t => t.mode === 'c1')!, d = drive(doorOf(stops[0]), legsOf(stops))
  now += d.t
  const finish = { t: 'finish', token: me.token, run, trace: d.text } as const
  expect(why(new Game(store, new Hunt(rollSpots(seeded(8))), 1e9, () => now).answer(finish))).toContain('지도가 새로')
  expect(before.answer(finish)).toMatchObject({ t: 'result', saved: true, map: MAP })
})

test('every hunt has one silver cog by the earth mound of the test bed', () => {
  const { game, join } = setup(), { token } = join('언덕지기'), [x, z] = yardAt(...campus.yard.mound)
  for (let i = 0; i < 20; i++) {
    const { run, hidden } = start(game, token, 'hunt')
    expect(unseal(run, hidden, x, z, 4).map(i => KINDS[i.kind].name)).toEqual(['은 톱니'])
  }
})

test('spots are kept with their map and rolled again when it changes', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'spots-')), 'spots.json'), first = loadSpots(path)
  expect(loadSpots(path)).toEqual(first)
  writeFileSync(path, JSON.stringify({ map: 'older', spots: [[0, 0]] }))
  expect(readSpots(path)).toBeNull()
  expect(loadSpots(path).length).toBeGreaterThan(80)
  writeFileSync(path, JSON.stringify([[0, 0]]))
  expect(loadSpots(path).length).toBeGreaterThan(80)
  rmSync(dirname(path), { recursive: true })
})

test('a run that claims more time than its start signal allows is flagged for the prize check', () => {
  const { store, game, join, skip } = setup(), me = join('앞선이'), stops = campus.courses[0].stops, d = drive(doorOf(stops[0]), legsOf(stops)), { run } = me.next.find(t => t.mode === 'c1')!
  skip(60_000)
  game.answer({ t: 'go', run, ago: 0 })
  skip(5000)
  expect(game.answer({ t: 'finish', token: me.token, run, trace: d.text })).toMatchObject({ saved: true })
  expect(store.winners()[0].bestRuns).toMatch(/^c1:출발 신호보다 2\d초 빠름, 확인 필요$/)
})

test('a ranked run that turns out to be forged can be taken off the board', () => {
  const { store, game, join, skip } = setup(), stops = campus.courses[0].stops
  const runs = [SPEED, 7].map((speed, i) => { const me = join(`주자${i}`), { run } = me.next.find(t => t.mode === 'c1')!, d = drive(doorOf(stops[0]), legsOf(stops), { speed }); skip(d.t); game.answer({ t: 'finish', token: me.token, run, trace: d.text }); return run })
  expect(store.ranked().map(r => [r.nick, r.run])).toEqual([['주자0', runs[0]], ['주자1', runs[1]]])
  expect([store.decide(runs[0], true), store.decide(runs[0], false), store.decide(runs[0], false), store.decide('없는판', false)]).toEqual([false, true, false, false])
  skip(5000)
  expect(game.standing().boards.total.map(r => r.nick)).toEqual(['주자1'])
})

test('running one course over and over never costs the ticket of another', () => {
  const { game, join, skip } = setup(), me = join('한우물'), stops = campus.courses[1].stops, d = drive(doorOf(stops[0]), legsOf(stops)), { run } = me.next.find(t => t.mode === 'c2')!
  for (let i = 0; i < 80; i++) { skip(1000); start(game, me.token, 'c1') }
  skip(d.t)
  expect(game.answer({ t: 'finish', token: me.token, run, trace: d.text })).toMatchObject({ t: 'result', mode: 'c2', saved: true })
})

test('no thin wall of the test bed can be run through, while walking around it is fine', () => {
  const { game, join, skip } = setup(), me = join('벽뚫이')
  for (const [name, [s0, s1, t0, t1]] of Object.entries(campus.yard.parts)) {
    if (Math.min(s1 - s0, t1 - t0) > 0.7) continue
    const s = (s0 + s1) / 2, t = (t0 + t1) / 2, flat = s1 - s0 > t1 - t0, a = flat ? yardAt(s, t - 0.62) : yardAt(s - 0.62, t), b = flat ? yardAt(s, t + 0.62) : yardAt(s + 0.62, t)
    expect([name, throughThinWall(a, b), throughThinWall(b, a), throughThinWall(a, [a[0] + 0.1, a[1]])]).toEqual([name, true, true, false])
  }
  const way = route(campus.gate, yardAt(20, 7)), there = drive(campus.gate, way), outside = yardAt(20, -0.8), inside = yardAt(20, 0.8)
  const honest = new Run('hunt')
  let last: Pt = campus.gate
  for (const [ms, x, z] of readTrace(there.text, campus.gate)) { expect(throughThinWall(last, [x, z])).toBe(false); expect(honest.step(ms, x, z).some(e => e.t === 'cheat')).toBe(false); last = [x, z] }
  const cheat = drive(campus.gate, [...route(campus.gate, outside), outside, inside], { until: HUNT_MS }), { run } = me.next.find(t => t.mode === 'hunt')!
  skip(cheat.t)
  expect(why(game.answer({ t: 'finish', token: me.token, run, trace: cheat.text }))).toContain('움직임')
})

test('after a rejection the run that moves up still has its footprints', () => {
  const { store, game, join, skip } = setup(), me = join('두판'), stops = campus.courses[0].stops
  const [second, first] = [7, SPEED].map(speed => { const { run } = start(game, me.token, 'c1'), d = drive(doorOf(stops[0]), legsOf(stops), { speed }); skip(d.t); game.answer({ t: 'finish', token: me.token, run, trace: d.text }); return run })
  store.decide(first, false)
  expect(store.ranked().map(r => r.run)).toEqual([second])
  expect(store.trace(second)).toMatch(/^\d+,/)
})

test('the phone places every treasure exactly where the server scores it', () => {
  const hunt = new Hunt(spots)
  for (let seed = 0; seed < 40; seed++) {
    const mine = hunt.items(`r${seed}`, seed).toSorted((a, b) => a.id - b.id), seen = unseal(`r${seed}`, seal(`r${seed}`, mine), 0, 0, 700).toSorted((a, b) => a.id - b.id)
    expect(seen).toHaveLength(36)
    seen.forEach((s, i) => expect(Math.hypot(s.x - mine[i].x, s.z - mine[i].z)).toBeLessThan(1e-6))
  }
})

test('footprints are kept for the few best runs only, and a pile of unused tickets is cleared', () => {
  const { store, game, join, skip } = setup(), me = join('여러판'), pid = store.who(me.token)!, stops = campus.courses[0].stops
  const go = (speed: number) => { const { run } = start(game, me.token, 'c1'), d = drive(doorOf(stops[0]), legsOf(stops), { speed }); skip(d.t); game.answer({ t: 'finish', token: me.token, run, trace: d.text }); return run }
  const worst = go(6)
  const best = go(SPEED)
  go(7)
  const slower = [6.2, 6.4, 6.6].map(go)
  expect(store.traces(pid)).toHaveLength(5)
  expect(store.traces(pid)).toContain(best)
  expect(store.traces(pid)).not.toContain(worst)
  expect(slower).toHaveLength(3)
  const old = start(game, me.token, 'c1').run
  for (let i = 0; i < 59; i++) { skip(1); start(game, me.token, 'c1') }
  expect(store.ticket(old)).not.toBeNull()
  skip(1); start(game, me.token, 'c1')
  expect(store.ticket(old)).toBeNull()
  expect(store.ticket(best)).not.toBeNull()
})

test('a nickname belongs to the device that took it', () => {
  const { join } = setup(), a = join('도리도리')
  expect(why(join('도리 도리'))).toContain('이미')
  expect(join('도리도리', a.token).token).toBe(a.token)
})

test('asking to join again after the answer was lost gives the same player, not a taken nickname', () => {
  const { game, join } = setup(), mine = 'A'.repeat(24), first = join('끊긴폰', mine)
  expect(first).toMatchObject({ t: 'welcome', token: mine })
  expect(join('끊긴폰', mine)).toMatchObject({ t: 'welcome', token: mine, code: first.code })
  expect(why(join('끊긴폰'))).toContain('이미')
  expect(start(game, mine, 'c1').t).toBe('ticket')
})

test('a phone that remembers a login from before a reset simply registers again', () => {
  const old = setup().join('돌아온형').token, after = setup(), again = after.join('돌아온형', old)
  expect(again).toMatchObject({ t: 'welcome', nick: '돌아온형', best: {} })
  expect(again.token).toBe(old)
  expect(why(after.join('돌아온형', 'x'.repeat(24)))).toContain('이미')
  expect(after.join('짧은표', 'x').token).toHaveLength(24)
})

test('the prize code proves the nickname and is not kept in the clear', () => {
  const store = new Store(':memory:'), a = store.enter('일등', '', 1)!, b = store.enter('이등', '', 2)!
  expect(a.code).toMatch(/^[A-Z2-9]{8}$/)
  expect(store.enter('일등', a.token, 3)!.code).toBe(a.code)
  expect([store.owner(a.code), store.owner(b.code), store.owner('AAAAAAAA')]).toEqual(['일등', '이등', null])
  expect(JSON.stringify(store.winners())).not.toContain(a.code)
})

test('nickname filter', () => {
  expect(cleanNick('김기계').ok).toBe(true)
  for (const bad of ['a', '열한글자를넘는닉네임임', '<b>x</b>', '시1발아', 'F_u_c_k', '운영자']) expect(cleanNick(bad).ok).toBe(false)
})

test('doors and treasure spots stand on open ground', () => {
  for (const b of campus.buildings) if (b.door) expect(blocked(...b.door, 1)).toBe(false)
  expect(spots.length).toBeGreaterThan(80)
  for (const s of spots) expect(blocked(...s, 1)).toBe(false)
})
