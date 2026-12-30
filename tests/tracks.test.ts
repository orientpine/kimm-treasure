import { expect, test } from 'bun:test'
import { FEEL, fill, follow, IDLE, spawn, step, TICK } from '../shared/kart'
import { pilot } from '../shared/pilot'
import { Race } from '../shared/race'
import { drive } from '../shared/rival'
import { on, tracks } from '../shared/tracks'
import beds from '../shared/roadbed.json'
import { survey } from '../tools/roadbed'

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

test.each(tracks)('$id is wide enough everywhere for karts to pass each other, and never squeezed by a wall', t => {
  const tight = t.line.map((s, i) => ({ i, road: s.w * 2, walls: s.edge * 2 })).filter(s => s.road < 6.5 || s.walls < 7.2)
  expect(tight).toEqual([])
})

test.each(tracks)('$id has no jump into a bend and no cog box in one', t => {
  const bend = (from: number, long: number) => Math.max(...Array.from({ length: long }, (_, k) => Math.abs(t.line[on(t, from, k)].bend)))
  for (const r of t.ramps) expect([r.at, bend(r.at, 18) < 0.02]).toEqual([r.at, true])
  for (const b of t.boxes) expect([b, bend(b, 2) < 0.03]).toEqual([b, true])
})

test.each(tracks)('$id: clumsy thumbs still get round, never stuck and rarely into a wall', t => {
  const rand = seeded(5)
  for (let n = 0; n < 6; n++) {
    const k = spawn(t, n), late: ReturnType<typeof pilot>[] = []
    let ticks = 0, wobble = 0, aim = 0, crashes = 0, still = 0, worst = 0
    for (; ticks < 60 * 260 && k.lap < t.laps; ticks++) {
      late.push(pilot(t, FEEL, k, { line: 0, skill: 1 }))
      const i = { ...(late.length > 9 ? late.shift()! : late[0]) }
      if (ticks % 14 === 0) aim = (rand() - 0.5) * 9
      wobble += (aim - wobble) * 0.2
      i.steer = Math.max(-15, Math.min(15, Math.round(i.steer + wobble)))
      step(t, FEEL, k, i)
      if (k.hit > 7) crashes++
      still = Math.hypot(k.vx, k.vz) < 3 ? still + 1 : 0
      worst = Math.max(worst, still)
    }
    expect(k.lap).toBe(t.laps)
    expect(ticks * TICK).toBeLessThan(t.length * t.laps / 18)
    expect(crashes).toBeLessThan(12)
    expect(worst * TICK).toBeLessThan(1.5)
  }
})

test.each(tracks)('$id: eight computers finish close together and hits never stop anyone for long', t => {
  const race = new Race(t, 9)
  for (let i = 0; i < 8; i++) race.join(i, `c${i}`, i, i)
  let longest = 0
  while (race.racers.some(r => !r.done) && race.tick < 60 * 260) { for (const r of race.racers) drive(race, r, () => false); race.advance(); for (const r of race.racers) longest = Math.max(longest, r.k.stun) }
  const done = race.racers.map(r => r.done * TICK).sort((a, b) => a - b)
  expect(done[0]).toBeGreaterThan(60)
  expect(done[7] - done[0]).toBeLessThan(20)
  expect(longest).toBeLessThan(1)
})

test('the surveyed road bed belongs to these courses and this campus', () => {
  // when this fails: bun tools/roadbed.ts
  for (const t of tracks) expect(beds[t.id as 'campus']).toEqual(survey(t))
})

test('weaving down the straights never beats driving the road', () => {
  const t = tracks[0], n = t.line.length, straight = (at: number) => { let b = 0; for (let j = 0; j < 11; j++) b += t.line[(at + j) % n].bend; return Math.abs(b * 2) < 0.22 }
  const race = (line: number, weave: null | { long: number; room: number; rest: number }) => {
    const k = spawn(t, 0)
    let ticks = 0, side = 1, rest = 0, on = 0
    for (; k.lap < t.laps && ticks < 60 * 260; ticks++) {
      const p = pilot(t, FEEL, k, { line, skill: 1 }), c = t.line[k.at], out = (k.x - c.x) * -c.dz + (k.z - c.z) * c.dx
      if (!weave || !straight(k.at) || k.air > 0.3) { step(t, FEEL, k, p); continue }
      if (k.drift) { const go = ++on < weave.long && k.drift * out < c.w * weave.room; if (!go) { side = -k.drift; rest = weave.rest } step(t, FEEL, k, { ...p, drift: go, steer: -13 * k.drift }); continue }
      on = 0
      if (rest-- > 0) { step(t, FEEL, k, { ...p, drift: false }); continue }
      step(t, FEEL, k, { ...p, drift: true, steer: k.held ? 0 : 8 * (Math.abs(out) > 1 ? (out > 0 ? -1 : 1) : side) })
    }
    return ticks
  }
  const plain = Math.min(...[-1, 0, 1].map(l => race(l, null)))
  for (const long of [15, 35, 60]) for (const room of [0.35, 0.6]) for (const rest of [2, 25]) expect(race(0, { long, room, rest })).toBeGreaterThan(plain)
})

test('the gauge only fills in bends, keeps what it has, and turns into at most two boosters', () => {
  const t = tracks[0], bendy = t.line.findIndex((_, i) => t.line.slice(i, i + 6).every(s => Math.abs(s.bend) > 0.03)), flat = t.line.findIndex((_, i) => t.line.slice(i, i + 30).length === 30 && t.line.slice(i, i + 30).every(s => Math.abs(s.bend) < 0.001))
  const put = (at: number, side: number) => { const s = t.line[at], k = spawn(t, 0); Object.assign(k, { x: s.x, y: s.y, z: s.z, vx: s.dx * 24, vz: s.dz * 24, at, a: Math.atan2(-s.dz, s.dx) }); for (let i = 0; i < 25; i++) step(t, FEEL, k, { ...IDLE, steer: 10 * side, drift: true }); return k }
  expect(put(flat, 1).charge).toBe(0)
  const k = put(bendy, t.line[bendy].bend > 0 ? -1 : 1)
  expect(k.charge).toBeGreaterThan(0)
  const kept = k.charge
  step(t, FEEL, k, IDLE)
  expect(k.charge).toBe(kept)
  for (let i = 0; i < 3; i++) fill(FEEL, k, 1)
  expect([k.stock, k.charge]).toEqual([2, 1])
  // lighting one makes room for the gauge that was waiting; holding the button lights no second one
  for (let i = 0; i < 200; i++) step(t, FEEL, k, { ...IDLE, fire: true })
  expect([k.stock, k.charge]).toEqual([2, 0])
})

test('letting go of a long drift gives a short burst, tapping gives none, and it stays weaker than a booster', () => {
  const t = tracks[0], bendy = t.line.findIndex((_, i) => t.line.slice(i, i + 12).every(s => Math.abs(s.bend) > 0.02)), s = t.line[bendy], side = s.bend > 0 ? -1 : 1
  const after = (held: number) => {
    const k = spawn(t, 0)
    Object.assign(k, { x: s.x, y: s.y, z: s.z, vx: s.dx * 24, vz: s.dz * 24, at: bendy, a: Math.atan2(-s.dz, s.dx) })
    for (let i = 0; i < held; i++) step(t, FEEL, k, { ...IDLE, steer: 8 * side, drift: true })
    step(t, FEEL, k, IDLE)
    return k.kick
  }
  expect(after(12)).toBe(0)
  expect(after(60)).toBeGreaterThanOrEqual(FEEL.burst[0])
  expect(after(60)).toBeLessThanOrEqual(FEEL.burst[1])
  expect(FEEL.burst[1] * (FEEL.burstTop - 1)).toBeLessThan((FEEL.boost * (FEEL.boostTop - 1)) / 3)
})

test('every choice of roads leads home through all stops in order, and none is much quicker than another', () => {
  const t = tracks[0], times: number[] = []
  for (let n = 0; n < 12; n++) {
    const k = spawn(t, 0), seen = [0], way = (leg: number) => (leg === 1 ? n % 2 : leg === 2 ? (n >> 1) % 2 : leg === 4 ? n % 3 : 0)
    let ticks = 0
    for (; k.lap < t.laps && ticks < 60 * 200; ticks++) { step(t, FEEL, k, pilot(t, FEEL, k, { line: 0, skill: 1, way })); if (k.lap !== seen[seen.length - 1]) seen.push(k.lap) }
    expect(seen).toEqual(Array.from({ length: t.laps + 1 }, (_, i) => i))
    times.push(ticks * TICK)
  }
  expect(Math.max(...times) - Math.min(...times)).toBeLessThan(4)
})

test('a kart that hits a wall head-on is on its way again within a second', () => {
  const t = tracks[0], s = t.line[300], k = spawn(t, 0), side = s.edge
  Object.assign(k, { x: s.x - s.dz * side, z: s.z + s.dx * side, y: s.y, at: 300, a: Math.atan2(-s.dx, -s.dz) })
  follow(t, k)
  const from = k.gone
  for (let n = 0; n < 60; n++) step(t, FEEL, k, IDLE)
  const then = k.gone
  expect(then).toBeGreaterThan(from)
  for (let n = 0; n < 60; n++) step(t, FEEL, k, IDLE)
  expect(k.gone - then).toBeGreaterThan(8)
})
