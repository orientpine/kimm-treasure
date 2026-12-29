import { expect, test } from 'bun:test'
import { campus, doorOf, inPoly, yardAt, type Pt } from '../shared/campus'
import { blocked, DOOR_R, PICK_R, SPEED } from '../shared/rules'
import { Run } from '../shared/run'
import { rollSpots } from '../server/spots'
import { posts } from '../shared/obstacles'
import { Walls } from '../src/player'

const walls = new Walls(posts()), STEP = SPEED / 60
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
const walk = (from: Pt, dir: number, seconds: number): Pt => {
  let [x, z] = from
  for (let i = 0; i < seconds * 60; i++) [x, z] = walls.slide(x + Math.sin(dir) * STEP, z + Math.cos(dir) * STEP)
  return [x, z]
}
const inside = ([x, z]: Pt) => campus.buildings.some(b => inPoly(x, z, b.poly))

/** Everywhere a player can stand, found by walking outward from the gate in two-metre steps, and which places lead where. */
const { reach, ways } = (() => {
  const key = (x: number, z: number) => `${Math.round(x / 2)},${Math.round(z / 2)}`, home = key(...campus.gate)
  const seen = new Map<string, Pt>([[home, campus.gate]]), ways = new Map<string, string[]>(), queue = [home]
  while (queue.length) {
    const from = queue.pop()!
    for (let k = 0; k < 8; k++) {
      const q = walk(seen.get(from)!, (k / 8) * Math.PI * 2, 15 / 60), id = key(...q)
      ways.set(id, [...(ways.get(id) ?? []), from])
      if (!seen.has(id)) { seen.set(id, q); queue.push(id) }
    }
  }
  return { reach: [...seen.values()], ways: { back: ways, home, seen } }
})()

test('a player pushing anywhere stays out of buildings, inside the fence and acceptable to the server', () => {
  const rand = seeded(11)
  for (let n = 0; n < 400; n++) {
    let [x, z] = reach[Math.floor(rand() * reach.length)], dir = rand() * 7
    const run = new Run('hunt')
    run.x = x; run.z = z
    for (let t = 100; t <= 6000; t += 100) {
      if (rand() < 0.08) dir += (rand() - 0.5) * 3
      for (let i = 0; i < 6; i++) [x, z] = walls.slide(x + Math.sin(dir) * STEP, z + Math.cos(dir) * STEP)
      expect(run.step(t, x, z)).toEqual([])
    }
    expect(inside([x, z])).toBe(false)
    expect(blocked(x, z, -0.35)).toBe(false)
  }
})

test('from every place a player can reach there is a way back to the gate', () => {
  const free = new Set([ways.home]), queue = [ways.home]
  while (queue.length) for (const id of ways.back.get(queue.pop()!) ?? []) if (!free.has(id)) { free.add(id); queue.push(id) }
  expect(reach.length).toBeGreaterThan(20_000)
  expect([...ways.seen.keys()].filter(id => !free.has(id)).map(id => ways.seen.get(id))).toEqual([])
})

test('every door ring can be entered on foot from the gate', () => {
  for (const code of ['GATE', ...campus.buildings.filter(b => b.door).map(b => b.code)]) {
    const [x, z] = doorOf(code)
    expect([code, reach.some(p => Math.hypot(p[0] - x, p[1] - z) < DOOR_R - 1)]).toEqual([code, true])
  }
})

test('every treasure spot can be picked up from somewhere a player can stand', () => {
  const near = ([x, z]: Pt, d: number) => reach.some(p => Math.hypot(p[0] - x, p[1] - z) < d)
  for (const seed of [3, 7]) expect(rollSpots(seeded(seed)).filter(s => !near(s, PICK_R))).toEqual([])
  expect(near(yardAt(...campus.yard.mound), PICK_R)).toBe(true)
})
