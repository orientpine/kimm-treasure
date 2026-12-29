import { expect, test } from 'bun:test'
import { FEEL, spawn, step, type Input } from '../shared/kart'
import { pilot } from '../shared/pilot'
import { type Answer, type Result, type Ticket, type Welcome } from '../shared/rules'
import { msOf, readTape, rerun, writeTape } from '../shared/tape'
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
  const join = (nick: string) => game.answer({ t: 'join', nick }) as Welcome
  const drive = (w: Welcome, id: string, l: { text: string; ticks: number }, wait = msOf(l.ticks)) => { const { run } = game.answer({ t: 'start', token: w.token, mode: id }) as Ticket; now += wait; return game.answer({ t: 'finish', token: w.token, run, trace: l.text }) }
  return { game, join, drive, store }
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
  const { game, join, drive } = setup(), both = join('둘다'), half = join('하나만'), late = join('나중이')
  for (const t of tracks) drive(both, t.id, slow[t.id])
  drive(half, 'short', quick.short)
  for (const t of tracks) drive(late, t.id, slow[t.id])
  const { boards } = game.standing()
  expect(boards.short.map(r => r.nick)).toEqual(['하나만', '둘다', '나중이'])
  // equal times: whoever set theirs first stays ahead
  expect(boards.total.map(r => r.nick)).toEqual(['둘다', '나중이'])
  expect(boards.total[0].ms).toBe(tracks.reduce((n, t) => n + msOf(slow[t.id].ticks), 0))
})

test('ghosts: the record holder, and the next one above me', () => {
  const { game, join, drive } = setup(), a = join('일등'), b = join('이등'), c = join('구경꾼')
  expect(why(game.answer({ t: 'ghost', mode: 'short', who: 'top' }))).toContain('아직')
  drive(a, 'short', quick.short); drive(b, 'short', slow.short)
  expect(game.answer({ t: 'ghost', mode: 'short', who: 'top', token: b.token })).toMatchObject({ nick: '일등', ms: msOf(quick.short.ticks), trace: quick.short.text })
  expect(game.answer({ t: 'ghost', mode: 'short', who: 'above', token: b.token })).toMatchObject({ nick: '일등' })
  expect(game.answer({ t: 'ghost', mode: 'short', who: 'above', token: c.token })).toMatchObject({ nick: '이등' })
})
