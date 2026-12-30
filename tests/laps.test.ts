import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawn, step, type Input } from '../shared/kart'
import { feelOf } from '../shared/machines'
import { pilot } from '../shared/pilot'
import { type Answer, type Result, type Ticket, type Welcome } from '../shared/rules'
import { movesOf, msOf, PACE, pathOf, readPath, readRun, rerun, sameHand, writeRun } from '../shared/tape'
import { STOPS } from '../shared/course'
import { Ways } from '../shared/way'
import { Game } from '../server/game'
import { Laps } from '../server/laps'
import { Store } from '../server/store'

const f = feelOf(1)

const ways = new Ways(2, 1 / f.grass)
/** One run by a hand that shakes by so much. */
const lap = (shake: number) => {
  const k = spawn(), tape: Input[] = []
  let seed = 11, sway = 0
  while (k.lap < STOPS.length && tape.length < 12_000) { const i = pilot(ways, f, k); seed = (seed * 16807) % 2147483647; sway = sway * 0.9 + (seed / 2147483647 - 0.5) * shake; i.steer = Math.max(-15, Math.min(15, Math.round(i.steer + sway))) || 0; tape.push(i); step(f, k, i) }
  return { text: writeRun({ kind: 1, tape: tape }), ticks: tape.length, tape }
}
const [quick, slow] = [lap(0), lap(5)].sort((a, b) => a.ticks - b.ticks).map(campus => ({ campus }))
const setup = (deadline = 1e12) => {
  let now = 1000
  const judge = new Laps(), store = new Store(':memory:', judge.modes), game = new Game(store, judge, deadline, () => now)
  const enter = (nick: string) => game.answer({ t: 'join', nick }) as Welcome
  const drive = (w: Welcome, id: string, l: { text: string; ticks: number }, wait = msOf(l.ticks)) => { const { run } = game.answer({ t: 'start', token: w.token, mode: id }) as Ticket; now += wait; return game.answer({ t: 'finish', token: w.token, run, trace: l.text }) }
  return { game, join: enter, drive, store, wait: (ms: number) => { now += ms } }
}
const why = (a: Answer) => (a.t === 'nope' ? a.why : a.t)

test('a tape survives being written down and drives to the same finish', () => {
  const q = quick.campus
  expect(readRun(q.text, 1e6)).toEqual({ kind: 1, tape: q.tape })
  expect(rerun({ kind: 1, tape: q.tape })).toBe(q.ticks)
  expect(q.text.length).toBeLessThan(40_000)
})

test('only the time the server drives itself counts', () => {
  const { join, drive } = setup(), r = drive(join('첫차'), 'campus', quick.campus) as Result
  expect(r).toMatchObject({ t: 'result', saved: true, ms: msOf(quick.campus.ticks), rank: 1 })
})

test('forged tapes are refused', () => {
  const { join, drive } = setup(), w = join('꼼수왕')
  expect(why(drive(w, 'campus', quick.campus, 1000))).toContain('시간이 맞지')
  expect(why(drive(w, 'campus', { text: writeRun({ kind: 1, tape: quick.campus.tape.slice(0, -40) }), ticks: quick.campus.ticks }))).toContain('끝까지')
  for (const text of ['', 'zz.', '1.fz', '<b>', 'zzzz.f0,'.repeat(40)]) expect(why(drive(w, 'campus', { text, ticks: 9999 }))).toMatch(/읽을 수 없|비어/)
})

test('one board holds the prize ranking: best run of each, and whoever set an equal time first stays ahead', () => {
  const { game, join, drive } = setup(), a = join('빠른이'), b = join('느린이')
  drive(b, 'campus', slow.campus); drive(a, 'campus', slow.campus); drive(a, 'campus', quick.campus)
  const { boards } = game.standing()
  expect(boards).toEqual({ campus: [expect.objectContaining({ nick: '빠른이', ms: msOf(quick.campus.ticks) }), expect.objectContaining({ nick: '느린이', ms: msOf(slow.campus.ticks) })] })
  const store = new Store(':memory:', ['campus'])
  for (const [i, nick] of ['먼저', '나중'].entries()) { const { pid } = store.enter(nick, '', 1)!; store.open(nick, pid, 'campus', 1, 1, ''); store.close(store.ticket(nick)!, 80_000, 0, 100 + i, 0, true, '{"saved":true,"held":false,"ms":80000}', 'x') }
  expect(store.boards().campus.map(r => r.nick)).toEqual(['먼저', '나중'])
  expect(store.winners()).toMatchObject([{ place: 1, nick: '먼저', seconds: 80 }, { place: 2, nick: '나중' }])
})

test('ghosts: the record holder, and the next one above me', () => {
  const { game, join, drive } = setup(), a = join('일등'), b = join('이등'), c = join('구경꾼')
  expect(why(game.answer({ t: 'ghost', mode: 'campus', who: 'top' }))).toContain('아직')
  drive(a, 'campus', quick.campus); drive(b, 'campus', slow.campus)
  expect(game.answer({ t: 'ghost', mode: 'campus', who: 'top', token: b.token })).toMatchObject({ nick: '일등', ms: msOf(quick.campus.ticks) })
  expect(game.answer({ t: 'ghost', mode: 'campus', who: 'above', token: b.token })).toMatchObject({ nick: '일등' })
  expect(game.answer({ t: 'ghost', mode: 'campus', who: 'above', token: c.token })).toMatchObject({ nick: '이등' })
})

test('nobody can win with what the ghosts show: no buttons in it, and a copied run waits for a person instead of going on the board', () => {
  const { game, join, drive } = setup(), a = join('주인공'), b = join('베낌이')
  drive(a, 'campus', quick.campus)
  const g = game.answer({ t: 'ghost', mode: 'campus', who: 'top', token: b.token }) as Extract<Answer, { t: 'ghost' }>
  expect(Object.keys(g).sort()).toEqual(['ms', 'nick', 'path', 't'])
  expect(why(drive(b, 'campus', { text: g.path, ticks: quick.campus.ticks }))).toContain('읽을 수 없')
  expect(drive(b, 'campus', quick.campus)).toMatchObject({ saved: false, held: true, alike: true, rank: 0, best: 0 })
  // nudging a few buttons does not make it one's own
  const edited = quick.campus.tape.map((i, n) => (n % 40 === 0 ? { ...i, steer: Math.max(-15, i.steer - 1) } : i))
  const like = (a: string, b: string) => sameHand(movesOf(a), movesOf(b))
  expect(like(writeRun({ kind: 1, tape: edited }), quick.campus.text)).toBe(true)
  // nor does starting a moment later
  expect(like(writeRun({ kind: 1, tape: [...quick.campus.tape.slice(0, 5), quick.campus.tape[5], quick.campus.tape[5], ...quick.campus.tape.slice(6)] }), quick.campus.text)).toBe(true)
  expect(like(slow.campus.text, quick.campus.text)).toBe(false)
  expect(drive(b, 'campus', slow.campus)).toMatchObject({ saved: true })
  const path = readPath(pathOf({ kind: 1, tape: quick.campus.tape })).spots
  expect(path).toHaveLength(Math.ceil(quick.campus.ticks / PACE))
})

test('stored runs are read once, not for every new one, so that nobody else waits for it', () => {
  let reads = 0
  const judge = new Laps(), others = Array.from({ length: 50 }, (_, i) => ({ run: `r${i}`, trace: () => { reads++; return quick.campus.text } }))
  for (let i = 0; i < 5; i++) expect(judge.copied(slow.campus.text, others)).toBeNull()
  expect(reads).toBe(50)
})

test('what is remembered of a run stays small however much it steers', () => {
  const noisy = (seed: number) => writeRun({ kind: 1, tape: Array.from({ length: 20_000 }, (_, n) => ({ ...slow.campus.tape[0], steer: ((n * 7919 + seed * 104_729) % 31) - 15 })) })
  const prints = movesOf(noisy(1))
  expect(prints.byteLength).toBeLessThanOrEqual(4096)
  expect(sameHand(prints, movesOf(noisy(1)))).toBe(true)
})

test('records driven under older rules leave the boards', () => {
  const at = join(mkdtempSync(join(tmpdir(), 'rules-')), 'kart.sqlite')
  for (const [key, seen] of [['old', 1], ['new', 0]] as const) {
    const store = new Store(at, ['campus'], key)
    if (key === 'old') { const { pid } = store.enter('옛사람', '', 1)!; store.open('r1', pid, 'campus', 1, 1, key); store.close(store.ticket('r1')!, 80_000, 0, 9, 0, true, '{"saved":true,"held":false,"ms":80000}', 'x') }
    expect(store.boards().campus).toHaveLength(seen)
    expect(store.ghost('campus', null, 'top') === null).toBe(!seen)
    if (key === 'new') {
      const pid = store.ticket('r1')!.pid
      store.open('r2', pid, 'campus', 1, 1, key); store.close(store.ticket('r2')!, 95_000, 0, 20, 0, true, '{"saved":true,"held":false,"ms":95000}', 'y')
      // the faster run of the older rules neither shows up for the prize check nor pushes the valid one's tape out
      expect(store.ranked().map(r => [r.mode, r.run, r.ms])).toEqual([['campus', 'r2', 95_000]])
      expect(store.trace('r2')).toBe('y')
    }
  }
  rmSync(dirname(at), { recursive: true })
})

test('a tape longer than its ticket is old is turned down without being driven', () => {
  const tape = writeRun({ kind: 1, tape: Array.from({ length: 30_000 }, (_, n) => ({ ...slow.campus.tape[0], steer: n % 7 })) }), judge = new Laps()
  expect(judge.check({ mode: 'campus' } as never, tape, 5000)).toContain('시간이 맞지 않아')
  // with time enough the same tape is driven
  expect(judge.check({ mode: 'campus' } as never, tape, 10_000_000)).toContain('끝까지')
})

test('a player may drive the same way twice', () => {
  const { join, drive } = setup(), a = join('한결이')
  drive(a, 'campus', slow.campus)
  expect(drive(a, 'campus', slow.campus)).toMatchObject({ saved: true })
})

test('another browser with the prize code goes on as the same player, and only the code opens that', () => {
  const { game, join, drive } = setup(), phone = join('두집살림'), fresh = 'A'.repeat(24)
  drive(phone, 'campus', slow.campus)
  expect(game.answer({ t: 'join', nick: '두집살림', token: fresh })).toMatchObject({ t: 'nope', why: expect.stringContaining('이어 쓰기') })
  for (const code of ['', 'XXXXXXXX', 'x'.repeat(30)]) expect(game.answer({ t: 'link', code, token: fresh })).toMatchObject({ t: 'nope' })
  // typed with a gap and in small letters it is the same code
  const there = game.answer({ t: 'link', code: `${phone.code.slice(0, 4)} ${phone.code.slice(4).toLowerCase()}`, token: fresh }) as Welcome
  expect(there).toMatchObject({ t: 'welcome', nick: '두집살림', code: '' })
  expect(drive({ ...there, token: fresh }, 'campus', quick.campus)).toMatchObject({ saved: true, rank: 1 })
  // one row, not two, and the first phone still belongs to it
  expect(game.standing().boards.campus).toEqual([expect.objectContaining({ nick: '두집살림', ms: msOf(quick.campus.ticks) })])
  expect(game.answer({ t: 'join', nick: '두집살림', token: phone.token })).toMatchObject({ code: phone.code })
  // renamed on one of them, the other takes the new name over instead of putting the old one back
  expect(game.answer({ t: 'join', nick: '한집살림', token: fresh })).toMatchObject({ nick: '한집살림' })
  expect(game.answer({ t: 'join', nick: '두집살림', token: phone.token, again: true })).toMatchObject({ nick: '한집살림' })
})

test('a run thrown out by mistake comes back with its tape', () => {
  const { store, join, game, wait } = setup(), a = join('억울이')
  const { run } = game.answer({ t: 'start', token: a.token, mode: 'campus' }) as Ticket
  game.answer({ t: 'go', run, ago: 0 })
  wait(msOf(slow.campus.ticks))
  expect(game.answer({ t: 'finish', token: a.token, run, trace: slow.campus.text })).toMatchObject({ saved: true })
  expect(store.decide(run, false)).toBe(true)
  for (let i = 0; i < 2; i++) expect(store.boards().campus).toEqual([])
  expect(store.trace(run)).toBe(slow.campus.text)
  expect(store.decide(run, true)).toBe(true)
  expect(store.boards().campus.map(r => r.nick)).toEqual(['억울이'])
  expect(store.runsOf('억울이')).toEqual([run])
  expect(store.winners()[0].bestRuns).not.toContain('출발 신호 없음')
})

test('a board that is kept in memory still shows at once what the operator, a new nickname and a new run change', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kept-')), at = join(dir, 'kart.sqlite'), store = new Store(at, ['campus'], 'k'), token = 'a'.repeat(24), names = () => store.boards().campus.map(r => `${r.nick} ${r.ms}`)
  const drive = (run: string, pid: string, ms: number) => { store.open(run, pid, 'campus', 1, 1, 'k'); store.close(store.ticket(run)!, ms, 0, 2, 0, true, JSON.stringify({ ms, score: 0, found: 7, saved: true, held: false }), 'x') }
  const one = store.enter('하나', token, 1)!, two = store.enter('둘', 'b'.repeat(24), 1)!
  drive('r1', one.pid, 100); drive('r2', two.pid, 200)
  expect(names()).toEqual(['하나 100', '둘 200'])
  // the operator's tool is another program with the same file open
  new Store(at, ['campus'], 'k').decide('r1', false)
  expect([names(), store.rank(two.pid, 'campus')]).toEqual([['둘 200'], 1])
  new Store(at, ['campus'], 'k').decide('r1', true)
  expect(names()).toEqual(['하나 100', '둘 200'])
  store.enter('새 하나', token, 3)
  expect(names()).toEqual(['새 하나 100', '둘 200'])
  drive('r3', two.pid, 50)
  expect(names()).toEqual(['둘 50', '새 하나 100'])
  rmSync(dir, { recursive: true })
})

test('a run as good as the same as someone else\'s is kept for a person to decide, and never stands in the way of the one it is like', () => {
  const { game, join, drive, store } = setup(), a = join('주인공'), b = join('닮은이'), names = () => store.boards().campus.map(r => r.nick), first = drive(a, 'campus', quick.campus) as Result
  const copy = drive(b, 'campus', quick.campus) as Result
  // the phone is told that it is looked at, but not whose run it is like
  expect(JSON.stringify(copy)).not.toContain(first.run)
  expect(names()).toEqual(['주인공'])
  expect(store.held()).toMatchObject([{ run: copy.run, nick: '닮은이', alike: first.run, whose: '주인공', ms: copy.ms }])
  expect(store.trace(copy.run)).toBe(quick.campus.text)
  // sent once more, as after a lost answer, it is still the same one
  expect(game.answer({ t: 'finish', token: b.token, run: copy.run, trace: quick.campus.text })).toMatchObject({ run: copy.run, held: true, alike: true })
  expect(store.held()).toHaveLength(1)
  // whoever was copied goes on racing in the same way
  expect(drive(a, 'campus', quick.campus)).toMatchObject({ saved: true, held: false })
  // let in, it counts like any other
  expect(store.decide(copy.run, true)).toBe(true)
  expect([names().sort(), store.held()]).toEqual([['닮은이', '주인공'], []])
  // and still does not stop the one it is like, only a third who comes with the same
  expect(drive(a, 'campus', quick.campus)).toMatchObject({ saved: true, held: false })
  expect(store.others('campus', a.t && store.who(a.token)!).map(o => o.run)).toEqual([])
  expect(store.others('campus', '').map(o => o.run)).toContain(copy.run)
  // turned down, it is off the board and still not compared with anybody
  expect(store.decide(copy.run, false)).toBe(true)
  expect(names()).toEqual(['주인공'])
  expect(drive(a, 'campus', quick.campus)).toMatchObject({ saved: true })
})

test('only the best few such runs of one player wait, and none that was driven after the deadline', () => {
  const { game, join, drive, store } = setup(), a = join('주인공'), b = join('닮은이')
  drive(a, 'campus', quick.campus)
  const told = Array.from({ length: 8 }, () => drive(b, 'campus', quick.campus) as Result), all = told.map(r => r.run)
  // nobody is told that a run is looked at when it is not, neither at once nor when it is sent again
  expect(told.map(r => r.held)).toEqual([true, true, true, true, true, false, false, false])
  for (const r of told) expect(game.answer({ t: 'finish', token: b.token, run: r.run, trace: quick.campus.text })).toMatchObject({ held: r.held, saved: false, alike: true })
  expect(store.held()).toHaveLength(5)
  expect(all.filter(run => store.trace(run))).toHaveLength(5)
  const late = setup(1000 + 2 * msOf(quick.campus.ticks) + 1), c = late.join('주인공'), d = late.join('닮은이')
  late.drive(c, 'campus', quick.campus)
  expect(late.drive(d, 'campus', quick.campus)).toMatchObject({ held: true })
  late.wait(3_600_000)
  expect(late.game.answer({ t: 'finish', token: d.token, run: d.next[0].run, trace: quick.campus.text })).toMatchObject({ t: 'result', saved: false, held: false })
  expect(late.store.held()).toHaveLength(1)
})
