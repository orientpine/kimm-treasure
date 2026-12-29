import { expect, test } from 'bun:test'
import { campus, doorOf, type Pt } from '../shared/campus'
import { blocked, cleanNick, GRACE_MS, HUNT_MS, SPEED, type Answer, type Result, type Ticket, type Welcome } from '../shared/rules'
import { Run, Trace, unseal } from '../shared/run'
import { Game } from '../server/game'
import { rollSpots } from '../server/spots'
import { Store } from '../server/store'
import { route } from '../tools/route'

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
const spots = rollSpots(seeded(7))

const setup = (deadline = 1e9) => {
  let now = 1000
  const store = new Store(':memory:'), game = new Game(store, spots, deadline, () => now)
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
  skip(HUNT_MS)
  expect(mine.found).toBeGreaterThan(0)
  expect(game.answer({ t: 'finish', token, run, trace: d.text })).toMatchObject({ t: 'result', score: mine.score, found: mine.found, rank: 1 })
})

test('the deadline: no new starts, a run proven to end in time may arrive during the grace, then the order is final', () => {
  const DEADLINE = 200_000, { game, join, skip } = setup(DEADLINE), stops = campus.courses[0].stops, d = drive(doorOf(stops[0]), legsOf(stops))
  const [inTime, over, unproven, tooLate] = ['제시간', '막판이', '증거없', '지각생'].map(n => { const w = join(n); return { token: w.token, run: w.next.find(t => t.mode === 'c1')!.run } })
  const go = (p: { run: string }, ago: number) => game.answer({ t: 'go', run: p.run, ago }), finish = (p: { token: string; run: string }) => game.answer({ t: 'finish', ...p, trace: d.text })
  skip(DEADLINE - 1000 - 50_000)
  go(inTime, 1000); go(tooLate, 1000)
  skip(45_000)
  go(over, 0)
  skip(5_000)
  expect(why(game.answer({ t: 'start', token: inTime.token, mode: 'c1' }))).toContain('끝났어요')
  expect(join('늦은이').next).toEqual([])
  expect(game.standing().phase).toBe('settling')
  skip(60_000)
  expect(finish(inTime)).toMatchObject({ saved: true, rank: 1, next: [] })
  expect(finish(over)).toMatchObject({ saved: false })
  expect(finish(unproven)).toMatchObject({ saved: false })
  skip(GRACE_MS)
  expect(finish(tooLate)).toMatchObject({ saved: false })
  expect(game.standing()).toMatchObject({ phase: 'final', boards: { c1: [{ nick: '제시간' }] } })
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

test('a nickname belongs to the device that took it', () => {
  const { join } = setup(), a = join('도리도리')
  expect(why(join('도리 도리'))).toContain('이미')
  expect(join('도리도리', a.token).token).toBe(a.token)
})

test('a phone that remembers a login from before a reset simply registers again', () => {
  const old = setup().join('돌아온형').token, again = setup().join('돌아온형', old)
  expect(again).toMatchObject({ t: 'welcome', nick: '돌아온형', best: {} })
  expect(again.token).not.toBe(old)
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
