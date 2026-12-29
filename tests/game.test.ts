import { expect, test } from 'bun:test'
import { campus, doorOf } from '../shared/campus'
import { blocked, cleanNick, COUNTDOWN_MS, HUNT_MS, SPEED, type FromServer } from '../shared/rules'
import { Game, type Player } from '../server/game'
import { rollSpots } from '../server/spots'
import { Store } from '../server/store'
import { route } from '../tools/route'

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
const spots = rollSpots(seeded(7))

const setup = (deadline = 1e9) => {
  let now = 1000
  const game = new Game(new Store(':memory:'), spots, deadline, () => now, seeded(3))
  const join = (nick: string, token?: string) => {
    const log: FromServer[] = []
    return { log, p: game.join({ t: 'hello', nick, token }, m => log.push(m)) as Player }
  }
  const walk = (p: Player, to: [number, number], speed = SPEED) => {
    for (const [x, z] of route([p.x, p.z], to)) {
      for (;;) {
        const d = Math.hypot(x - p.x, z - p.z)
        if (d < 0.05) break
        now += 100
        const s = Math.min(1, (speed * 0.1) / d), ax = p.x, az = p.z
        game.handle(p, { t: 'p', x: p.x + (x - p.x) * s, z: p.z + (z - p.z) * s, r: 0 })
        if (p.x === ax && p.z === az) return false
      }
    }
    return true
  }
  return { game, join, walk, skip: (ms: number) => { now += ms } }
}
const last = <T extends FromServer['t']>(log: FromServer[], t: T) => log.findLast(m => m.t === t) as Extract<FromServer, { t: T }> | undefined

test('every course can be run in order and lands on both boards', () => {
  const { game, join, walk, skip } = setup()
  const { p, log } = join('첫주자')
  for (const c of campus.courses) {
    game.handle(p, { t: 'start', mode: c.id })
    skip(COUNTDOWN_MS)
    for (const s of c.stops.slice(1)) expect(walk(p, doorOf(s))).toBe(true)
    const end = last(log, 'end')!
    expect(end.mode).toBe(c.id)
    expect(end.ms / 1000).toBeGreaterThan((c.length * 0.85) / SPEED)
    expect(end.score).toBeLessThanOrEqual(1000)
    expect(game.boards[c.id][0].nick).toBe('첫주자')
  }
  expect(game.boards.total[0].score).toBe(campus.courses.reduce((n, c) => n + game.boards[c.id][0].score, 0))
})

test('skipping the middle stop does not finish a course', () => {
  const { game, join, walk, skip } = setup()
  const { p, log } = join('지름길')
  game.handle(p, { t: 'start', mode: 'c2' })
  skip(COUNTDOWN_MS)
  walk(p, doorOf('S8'))
  expect(last(log, 'end')).toBeUndefined()
  expect(last(log, 'cp')).toBeUndefined()
})

test('teleports, overspeed and walking through walls are pushed back', () => {
  const { game, join, walk, skip } = setup()
  const { p, log } = join('순간이동')
  game.handle(p, { t: 'start', mode: 'c1' })
  const [x, z] = doorOf('S6')
  skip(COUNTDOWN_MS + 200)
  game.handle(p, { t: 'p', x, z, r: 0 })
  expect([p.x, p.z]).toEqual(doorOf('S1'))
  expect(last(log, 'snap')).toMatchObject({ x: p.x, z: p.z })
  expect(walk(p, doorOf('S2'), SPEED * 1.5)).toBe(false)
  const s1 = campus.buildings.find(b => b.code === 'S1')!.poly
  const mid = [s1.reduce((n, q) => n + q[0], 0) / s1.length, s1.reduce((n, q) => n + q[1], 0) / s1.length]
  skip(60_000)
  const before = [p.x, p.z]
  game.handle(p, { t: 'p', x: mid[0], z: mid[1], r: 0 })
  expect([p.x, p.z]).toEqual(before)
})

test('treasure is revealed only nearby, scored once, and the hunt ends on the clock', () => {
  const { game, join, walk, skip } = setup()
  const { p, log } = join('보물왕')
  game.handle(p, { t: 'start', mode: 'hunt' })
  skip(COUNTDOWN_MS)
  const items = p.run!.items
  expect(items.reduce((n, i) => n + [10, 30, 60, 200][i.kind], 0)).toBe(1000)
  const it = items.toSorted((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]
  walk(p, [it.x, it.z])
  for (const m of log) if (m.t === 'near') for (const [, x, z] of m.items) expect(Math.hypot(x - it.x, z - it.z)).toBeLessThan(200)
  expect(last(log, 'got')!.score).toBe(p.run!.score)
  const score = p.run!.score
  skip(HUNT_MS)
  game.tick()
  expect(last(log, 'end')).toMatchObject({ mode: 'hunt', score, saved: true, rank: 1 })
})

test('after the deadline nothing starts and a late finish is not saved', () => {
  const { game, join, skip } = setup(100_000)
  const { p, log } = join('지각생')
  game.handle(p, { t: 'start', mode: 'hunt' })
  skip(HUNT_MS + COUNTDOWN_MS)
  game.tick()
  expect(last(log, 'end')!.saved).toBe(false)
  expect(game.boards.hunt).toEqual([])
  game.handle(p, { t: 'start', mode: 'hunt' })
  expect(last(log, 'nope')!.why).toContain('끝났어요')
})

test('a nickname belongs to the device that took it', () => {
  const { join } = setup()
  const a = join('도리도리')
  const token = last(a.log, 'welcome')!.token
  expect(join('도리 도리').p).toBeNull()
  expect(join('도리도리', token).p.pid).toBe(a.p.pid)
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
