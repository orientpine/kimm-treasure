import { expect, test } from 'bun:test'
import { FEEL, spawn, step, TICK } from '../shared/kart'
import { pilot } from '../shared/pilot'
import { Race } from '../shared/race'
import { drive } from '../shared/rival'
import { tracks } from '../shared/tracks'
import beds from '../shared/roadbed.json'
import { survey } from '../tools/roadbed'

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

test.each(tracks)('$id is wide enough everywhere for karts to pass each other, and never squeezed by a wall', t => {
  const tight = t.line.map((s, i) => ({ i, road: s.w * 2, walls: s.edge * 2 })).filter(s => s.road < 6.5 || s.walls < 7.4)
  expect(tight).toEqual([])
})

test.each(tracks)('$id has no jump into a bend and no cog box in one', t => {
  const n = t.line.length, bend = (from: number, long: number) => Math.max(...Array.from({ length: long }, (_, k) => Math.abs(t.line[(from + k) % n].bend)))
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
  for (const t of tracks) expect(beds[t.id as 'long']).toEqual(survey(t))
})

test('weaving down the straights for boosts never beats driving the road', () => {
  const t = tracks[0], n = t.line.length, straight = (at: number) => { let b = 0; for (let j = 0; j < 11; j++) b += t.line[(at + j) % n].bend; return Math.abs(b * 2) < 0.22 }
  const race = (weave: null | { level: number; room: number; rest: number }) => {
    const k = spawn(t, 0)
    let ticks = 0, side = 1, rest = 0
    for (; k.lap < t.laps && ticks < 60 * 260; ticks++) {
      const p = pilot(t, FEEL, k, { line: 0, skill: 1 }), c = t.line[k.at], out = (k.x - c.x) * -c.dz + (k.z - c.z) * c.dx
      if (!weave || !straight(k.at) || k.air > 0.3) { step(t, FEEL, k, p); continue }
      if (k.drift) { const on = k.charge < FEEL.charge[weave.level] && k.drift * out < c.w * weave.room; if (!on) { side = -k.drift; rest = weave.rest } step(t, FEEL, k, { ...p, drift: on, steer: -13 * k.drift }); continue }
      if (rest-- > 0) { step(t, FEEL, k, { ...p, drift: false }); continue }
      step(t, FEEL, k, { ...p, drift: true, steer: k.held ? 0 : 8 * (Math.abs(out) > 1 ? (out > 0 ? -1 : 1) : side) })
    }
    return ticks
  }
  const plain = race(null)
  for (const level of [0, 1, 2]) for (const room of [0.35, 0.6]) for (const rest of [2, 10, 25]) expect(race({ level, room, rest })).toBeGreaterThan(plain)
})
