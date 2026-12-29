import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { FEEL, spawn, step, type Input } from '../shared/kart'
import { pilot } from '../shared/pilot'
import { type Answer, type Result, type Ticket, type Welcome } from '../shared/rules'
import { movesOf, msOf, PACE, pathOf, readPath, readTape, rerun, sameHand, writeTape } from '../shared/tape'
import { track, tracks } from '../shared/tracks'
import { Game } from '../server/game'
import { Laps } from '../server/laps'
import { Store } from '../server/store'

const lap = (id: string, skill = 1, line = 0) => {
  const t = track(id), k = spawn(t, 0), tape: Input[] = []
  while (k.lap < t.laps) { const i = pilot(t, FEEL, k, { line, skill }); tape.push(i); step(t, FEEL, k, i) }
  return { text: writeTape(tape), ticks: tape.length, tape }
}
const quick = Object.fromEntries(tracks.map(t => [t.id, lap(t.id)])), slow = Object.fromEntries(tracks.map(t => [t.id, lap(t.id, 0, 2)]))
const setup = (deadline = 1e12) => {
  let now = 1000
  const judge = new Laps(), store = new Store(':memory:', judge.modes), game = new Game(store, judge, deadline, () => now)
  const enter = (nick: string) => game.answer({ t: 'join', nick }) as Welcome
  const drive = (w: Welcome, id: string, l: { text: string; ticks: number }, wait = msOf(l.ticks)) => { const { run } = game.answer({ t: 'start', token: w.token, mode: id }) as Ticket; now += wait; return game.answer({ t: 'finish', token: w.token, run, trace: l.text }) }
  return { game, join: enter, drive, store }
}
const why = (a: Answer) => (a.t === 'nope' ? a.why : a.t)

test('a tape survives being written down and drives to the same finish', () => {
  for (const t of tracks) { const q = quick[t.id]; expect(readTape(q.text, 1e6)).toEqual(q.tape); expect(rerun(t, q.tape)).toBe(q.ticks); expect(q.text.length).toBeLessThan(40_000) }
})

test('only the time the server drives itself counts', () => {
  const { join, drive } = setup(), r = drive(join('첫차'), 'long', quick.long) as Result
  expect(r).toMatchObject({ t: 'result', saved: true, ms: msOf(quick.long.ticks), rank: 1 })
})

test('forged tapes are refused', () => {
  const { join, drive } = setup(), w = join('꼼수왕')
  expect(why(drive(w, 'long', quick.long, 1000))).toContain('시간이 맞지')
  expect(why(drive(w, 'long', { text: writeTape(quick.long.tape.slice(0, -40)), ticks: quick.long.ticks }))).toContain('끝까지')
  for (const text of ['', 'zz.', '1.f9', '<b>', 'zzzz.f0,'.repeat(40)]) expect(why(drive(w, 'long', { text, ticks: 9999 }))).toMatch(/읽을 수 없|비어/)
})

test('one board holds the prize ranking: best run of each, and whoever set an equal time first stays ahead', () => {
  const { game, join, drive } = setup(), a = join('빠른이'), b = join('느린이')
  drive(b, 'long', slow.long); drive(a, 'long', slow.long); drive(a, 'long', quick.long)
  const { boards } = game.standing()
  expect(boards).toEqual({ long: [expect.objectContaining({ nick: '빠른이', ms: msOf(quick.long.ticks) }), expect.objectContaining({ nick: '느린이', ms: msOf(slow.long.ticks) })] })
  const store = new Store(':memory:', ['long'])
  for (const [i, nick] of ['먼저', '나중'].entries()) { const { pid } = store.enter(nick, '', 1)!; store.open(nick, pid, 'long', 1, 1, ''); store.close(store.ticket(nick)!, 80_000, 0, 100 + i, 0, true, '{"saved":true,"held":false,"ms":80000}', 'x') }
  expect(store.boards().long.map(r => r.nick)).toEqual(['먼저', '나중'])
  expect(store.winners()).toMatchObject([{ place: 1, nick: '먼저', seconds: 80 }, { place: 2, nick: '나중' }])
})

test('ghosts: the record holder, and the next one above me', () => {
  const { game, join, drive } = setup(), a = join('일등'), b = join('이등'), c = join('구경꾼')
  expect(why(game.answer({ t: 'ghost', mode: 'long', who: 'top' }))).toContain('아직')
  drive(a, 'long', quick.long); drive(b, 'long', slow.long)
  expect(game.answer({ t: 'ghost', mode: 'long', who: 'top', token: b.token })).toMatchObject({ nick: '일등', ms: msOf(quick.long.ticks) })
  expect(game.answer({ t: 'ghost', mode: 'long', who: 'above', token: b.token })).toMatchObject({ nick: '일등' })
  expect(game.answer({ t: 'ghost', mode: 'long', who: 'above', token: c.token })).toMatchObject({ nick: '이등' })
})

test('nobody can win with what the ghosts show: no buttons in it, and a copied run is refused', () => {
  const { game, join, drive } = setup(), a = join('주인공'), b = join('베낌이'), t = track('long')
  drive(a, 'long', quick.long)
  const g = game.answer({ t: 'ghost', mode: 'long', who: 'top', token: b.token }) as Extract<Answer, { t: 'ghost' }>
  expect(Object.keys(g).sort()).toEqual(['ms', 'nick', 'path', 't'])
  expect(why(drive(b, 'long', { text: g.path, ticks: quick.long.ticks }))).toContain('읽을 수 없')
  expect(why(drive(b, 'long', quick.long))).toContain('다른 사람의 기록과 같아서')
  // nudging a few buttons does not make it one's own
  const edited = quick.long.tape.map((i, n) => (n % 40 === 0 ? { ...i, steer: Math.max(-15, i.steer - 1) } : i))
  const like = (a: string, b: string) => sameHand(movesOf(a), movesOf(b))
  expect(like(writeTape(edited), quick.long.text)).toBe(true)
  // nor does starting a moment later
  expect(like(writeTape([...quick.long.tape.slice(0, 5), quick.long.tape[5], quick.long.tape[5], ...quick.long.tape.slice(6)]), quick.long.text)).toBe(true)
  expect(like(slow.long.text, quick.long.text)).toBe(false)
  expect(drive(b, 'long', slow.long)).toMatchObject({ saved: true })
  const path = readPath(pathOf(t, quick.long.tape))
  expect(path).toHaveLength(Math.ceil(quick.long.ticks / PACE))
})

test('stored runs are read once, not for every new one, so live races are not held up', () => {
  let reads = 0
  const judge = new Laps(), others = Array.from({ length: 50 }, (_, i) => ({ run: `r${i}`, trace: () => { reads++; return quick.long.text } }))
  for (let i = 0; i < 5; i++) expect(judge.copied(slow.long.text, others)).toBe(false)
  expect(reads).toBe(50)
})

test('what is remembered of a run stays small however much it steers', () => {
  const noisy = (seed: number) => writeTape(Array.from({ length: 20_000 }, (_, n) => ({ ...slow.long.tape[0], steer: ((n * 7919 + seed * 104_729) % 31) - 15 })))
  const prints = movesOf(noisy(1))
  expect(prints.byteLength).toBeLessThanOrEqual(4096)
  expect(sameHand(prints, movesOf(noisy(1)))).toBe(true)
})

test('records driven under older rules leave the boards', () => {
  const at = join(mkdtempSync(join(tmpdir(), 'rules-')), 'kart.sqlite')
  for (const [key, seen] of [['old', 1], ['new', 0]] as const) {
    const store = new Store(at, ['long'], key)
    if (key === 'old') { const { pid } = store.enter('옛사람', '', 1)!; store.open('r1', pid, 'long', 1, 1, key); store.close(store.ticket('r1')!, 80_000, 0, 9, 0, true, '{"saved":true,"held":false,"ms":80000}', 'x') }
    expect(store.boards().long).toHaveLength(seen)
    expect(store.ghost('long', null, 'top') === null).toBe(!seen)
    if (key === 'new') {
      const pid = store.ticket('r1')!.pid
      store.open('r2', pid, 'long', 1, 1, key); store.close(store.ticket('r2')!, 95_000, 0, 20, 0, true, '{"saved":true,"held":false,"ms":95000}', 'y')
      // the faster run of the older rules neither shows up for the prize check nor pushes the valid one's tape out
      expect(store.ranked().map(r => [r.mode, r.run, r.ms])).toEqual([['long', 'r2', 95_000]])
      expect(store.trace('r2')).toBe('y')
    }
  }
  rmSync(dirname(at), { recursive: true })
})

test('a tape longer than its ticket is old is turned down without being driven', () => {
  const tape = writeTape(Array.from({ length: 30_000 }, (_, n) => ({ ...slow.long.tape[0], steer: n % 7 }))), judge = new Laps()
  expect(judge.check({ mode: 'long' } as never, tape, 5000)).toContain('시간이 맞지 않아')
  // with time enough the same tape is driven
  expect(judge.check({ mode: 'long' } as never, tape, 10_000_000)).toHaveProperty('ms')
})

test('a player may drive the same way twice', () => {
  const { join, drive } = setup(), a = join('한결이')
  drive(a, 'long', slow.long)
  expect(drive(a, 'long', slow.long)).toMatchObject({ saved: true })
})
