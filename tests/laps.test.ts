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
  const judge = new Laps(), store = new Store(':memory:', judge.modes, true), game = new Game(store, judge, deadline, () => now)
  const enter = (nick: string) => game.answer({ t: 'join', nick }) as Welcome
  const drive = (w: Welcome, id: string, l: { text: string; ticks: number }, wait = msOf(l.ticks)) => { const { run } = game.answer({ t: 'start', token: w.token, mode: id }) as Ticket; now += wait; return game.answer({ t: 'finish', token: w.token, run, trace: l.text }) }
  return { game, join: enter, drive, store }
}
const why = (a: Answer) => (a.t === 'nope' ? a.why : a.t)

test('a tape survives being written down and drives to the same finish', () => {
  for (const t of tracks) { const q = quick[t.id]; expect(readTape(q.text, 1e6)).toEqual(q.tape); expect(rerun(t, q.tape)).toBe(q.ticks); expect(q.text.length).toBeLessThan(40_000) }
})

test('only the time the server drives itself counts', () => {
  const { join, drive } = setup(), r = drive(join('첫차'), 'short', quick.short) as Result
  expect(r).toMatchObject({ t: 'result', saved: true, ms: msOf(quick.short.ticks), rank: 1 })
})

test('forged tapes are refused', () => {
  const { join, drive } = setup(), w = join('꼼수왕')
  expect(why(drive(w, 'short', quick.short, 1000))).toContain('시간이 맞지')
  expect(why(drive(w, 'short', { text: writeTape(quick.short.tape.slice(0, -40)), ticks: quick.short.ticks }))).toContain('끝까지')
  expect(why(drive(w, 'long', quick.short))).toContain('끝까지')
  for (const text of ['', 'zz.', '1.f9', '<b>', 'zzzz.f0,'.repeat(40)]) expect(why(drive(w, 'short', { text, ticks: 9999 }))).toMatch(/읽을 수 없|비어/)
})

test('the overall board adds both courses and leaves out whoever drove only one', () => {
  const { game, join, drive } = setup(), both = join('둘다'), half = join('하나만')
  for (const t of tracks) drive(both, t.id, slow[t.id])
  drive(half, 'short', quick.short)
  const { boards } = game.standing()
  expect(boards.short.map(r => r.nick)).toEqual(['하나만', '둘다'])
  expect(boards.total.map(r => r.nick)).toEqual(['둘다'])
  expect(boards.total[0].ms).toBe(tracks.reduce((n, t) => n + msOf(slow[t.id].ticks), 0))
})

test('equal times: whoever set theirs first stays ahead', () => {
  const store = new Store(':memory:', ['short', 'long'], true)
  for (const [i, nick] of ['먼저', '나중'].entries()) { const { pid } = store.enter(nick, '', 1)!; for (const mode of ['long', 'short']) { const run = nick + mode; store.open(run, pid, mode, 1, 1, ''); store.close(store.ticket(run)!, 80_000, 0, 100 + i, 0, true, '{"saved":true,"held":false,"ms":80000}', 'x') } }
  const b = store.boards()
  expect([b.short, b.total].map(l => l.map(r => r.nick))).toEqual([['먼저', '나중'], ['먼저', '나중']])
})

test('ghosts: the record holder, and the next one above me', () => {
  const { game, join, drive } = setup(), a = join('일등'), b = join('이등'), c = join('구경꾼')
  expect(why(game.answer({ t: 'ghost', mode: 'short', who: 'top' }))).toContain('아직')
  drive(a, 'short', quick.short); drive(b, 'short', slow.short)
  expect(game.answer({ t: 'ghost', mode: 'short', who: 'top', token: b.token })).toMatchObject({ nick: '일등', ms: msOf(quick.short.ticks) })
  expect(game.answer({ t: 'ghost', mode: 'short', who: 'above', token: b.token })).toMatchObject({ nick: '일등' })
  expect(game.answer({ t: 'ghost', mode: 'short', who: 'above', token: c.token })).toMatchObject({ nick: '이등' })
})

test('nobody can win with what the ghosts show: no buttons in it, and a copied run is refused', () => {
  const { game, join, drive } = setup(), a = join('주인공'), b = join('베낌이'), t = track('short')
  drive(a, 'short', quick.short)
  const g = game.answer({ t: 'ghost', mode: 'short', who: 'top', token: b.token }) as Extract<Answer, { t: 'ghost' }>
  expect(Object.keys(g).sort()).toEqual(['ms', 'nick', 'path', 't'])
  expect(why(drive(b, 'short', { text: g.path, ticks: quick.short.ticks }))).toContain('읽을 수 없')
  expect(why(drive(b, 'short', quick.short))).toContain('다른 사람의 기록과 같아서')
  // nudging a few buttons does not make it one's own
  const edited = quick.short.tape.map((i, n) => (n % 40 === 0 ? { ...i, steer: Math.max(-15, i.steer - 1) } : i))
  const like = (a: string, b: string) => sameHand(movesOf(a), movesOf(b))
  expect(like(writeTape(edited), quick.short.text)).toBe(true)
  // nor does starting a moment later
  expect(like(writeTape([...quick.short.tape.slice(0, 5), quick.short.tape[5], quick.short.tape[5], ...quick.short.tape.slice(6)]), quick.short.text)).toBe(true)
  expect(like(slow.short.text, quick.short.text)).toBe(false)
  expect(drive(b, 'short', slow.short)).toMatchObject({ saved: true })
  const path = readPath(pathOf(t, quick.short.tape))
  expect(path).toHaveLength(Math.ceil(quick.short.ticks / PACE))
})

test('stored runs are read once, not for every new one, so live races are not held up', () => {
  let reads = 0
  const judge = new Laps(), others = Array.from({ length: 50 }, (_, i) => ({ run: `r${i}`, trace: () => { reads++; return quick.short.text } }))
  for (let i = 0; i < 5; i++) expect(judge.copied(slow.short.text, others)).toBe(false)
  expect(reads).toBe(50)
})

test('what is remembered of a run stays small however much it steers', () => {
  const noisy = (seed: number) => writeTape(Array.from({ length: 20_000 }, (_, n) => ({ ...slow.short.tape[0], steer: ((n * 7919 + seed * 104_729) % 31) - 15 })))
  const prints = movesOf(noisy(1))
  expect(prints.byteLength).toBeLessThanOrEqual(4096)
  expect(sameHand(prints, movesOf(noisy(1)))).toBe(true)
})

test('records driven under older rules leave the boards', () => {
  const at = join(mkdtempSync(join(tmpdir(), 'rules-')), 'kart.sqlite')
  for (const [key, seen] of [['old', 1], ['new', 0]] as const) {
    const store = new Store(at, ['short', 'long'], true, key)
    if (key === 'old') { const { pid } = store.enter('옛사람', '', 1)!; store.open('r1', pid, 'short', 1, 1, key); store.close(store.ticket('r1')!, 80_000, 0, 9, 0, true, '{"saved":true,"held":false,"ms":80000}', 'x') }
    expect(store.boards().short).toHaveLength(seen)
    expect(store.ghost('short', null, 'top') === null).toBe(!seen)
    expect(store.boards().total).toHaveLength(0)
    if (key === 'new') {
      const pid = store.ticket('r1')!.pid
      for (const mode of ['short', 'long']) { store.open(mode, pid, mode, 1, 1, key); store.close(store.ticket(mode)!, 95_000, 0, 20, 0, true, '{"saved":true,"held":false,"ms":95000}', 'y') }
      // the faster run of the older rules neither shows up for the prize check nor pushes the valid one's tape out
      expect(store.ranked().map(r => [r.mode, r.run, r.ms])).toEqual([['short', 'short', 95_000], ['long', 'long', 95_000]])
      expect(store.trace('short')).toBe('y')
    }
  }
  rmSync(dirname(at), { recursive: true })
})

test('a tape longer than its ticket is old is turned down without being driven', () => {
  const tape = writeTape(Array.from({ length: 30_000 }, (_, n) => ({ ...slow.short.tape[0], steer: n % 7 }))), judge = new Laps()
  expect(judge.check({ mode: 'short' } as never, tape, 5000)).toContain('시간이 맞지 않아')
  // with time enough the same tape is driven
  expect(judge.check({ mode: 'short' } as never, tape, 10_000_000)).toHaveProperty('ms')
})

test('a player may drive the same way twice', () => {
  const { join, drive } = setup(), a = join('한결이')
  drive(a, 'short', slow.short)
  expect(drive(a, 'short', slow.short)).toMatchObject({ saved: true })
})
