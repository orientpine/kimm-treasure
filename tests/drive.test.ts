import { expect, test } from 'bun:test'
import { campus, inPoly } from '../shared/campus'
import { STOPS } from '../shared/course'
import { FEEL, fill, IDLE, spawn, speedOf, step, type Input, type Kart } from '../shared/kart'
import { paved, room } from '../shared/land'
import { pilot } from '../shared/pilot'
import { Ways } from '../shared/way'

const ways = new Ways(2, 1 / FEEL.grass), GO: Input = { ...IDLE, gas: 1 }
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
const hold = (k: Kart, i: Input, ticks: number) => { for (let n = 0; n < ticks; n++) step(FEEL, k, i); return k }
/** Somewhere open and paved, with a straight ahead of it. */
const onRoad = () => { const k = spawn(); Object.assign(k, { x: 60, z: -4, a: 0.45 }); return k }

test('it stands until told to go, brakes, and then backs up', () => {
  const k = onRoad(), from = [k.x, k.z]
  hold(k, IDLE, 60)
  expect([k.x, k.z]).toEqual(from)
  expect(speedOf(hold(k, GO, 90))).toBeGreaterThan(15)
  const fwd = () => k.vx * Math.cos(k.a) - k.vz * Math.sin(k.a)
  hold(k, { ...IDLE, gas: -1 }, 50)
  expect(fwd()).toBeLessThan(2)
  hold(k, { ...IDLE, gas: -1 }, 40)
  expect(fwd()).toBeLessThan(-3)
})

test('grass is slower than road, but nothing keeps anyone off it', () => {
  const road = speedOf(hold(onRoad(), GO, 150)), k = spawn()
  Object.assign(k, { x: -46, z: -70, a: -0.4 })
  expect(paved(k.x, k.z)).toBe(false)
  let top = 0
  for (let n = 0; n < 150; n++) { step(FEEL, k, GO); if (k.off) top = Math.max(top, speedOf(k)) }
  expect(top).toBeGreaterThan(5)
  expect(top).toBeLessThan(road * 0.75)
})

test('wild driving never gets into a building or off the grounds, and the button always leads back to a road', () => {
  const rand = seeded(11), inside = (k: Kart) => campus.buildings.some(b => inPoly(k.x, k.z, b.poly))
  for (let n = 0; n < 40; n++) {
    const k = spawn()
    let i: Input = GO
    for (let t = 0; t < 60 * 45; t++) {
      if (t % 25 === 0) i = { steer: Math.round(rand() * 30 - 15), gas: rand() < 0.85 ? 1 : -1, drift: rand() < 0.3, fire: rand() < 0.3, back: false }
      step(FEEL, k, i)
      if (inside(k) || !inPoly(k.x, k.z, campus.bound)) throw new Error(`${k.x.toFixed(1)}, ${k.z.toFixed(1)}`)
    }
    step(FEEL, k, { ...IDLE, back: true })
    expect([paved(k.x, k.z), room(k.x, k.z, 2) >= 2]).toEqual([true, true])
  }
})

test('a computer passes every stop in order and gets home', () => {
  const k = spawn(), seen: number[] = []
  let ticks = 0, slow = 0
  for (; k.lap < STOPS.length && ticks < 60 * 200; ticks++) { const l = k.lap; slow = speedOf(k) < 1.5 ? slow + 1 : 0; step(FEEL, k, { ...pilot(ways, FEEL, k), back: slow === 90 }); if (k.lap > l) seen.push(l) }
  expect(seen).toEqual(STOPS.map((_, i) => i))
  expect(ticks / 60).toBeGreaterThan(60)
})

test('the gauge fills when a drift gets round something, is kept, and turns into at most two boosters', () => {
  const k = hold(onRoad(), GO, 100)
  hold(k, { ...GO, steer: 10, drift: true }, 60)
  const got = k.charge + k.stock
  expect(got).toBeGreaterThan(0.1)
  hold(k, GO, 5)
  expect(k.charge + k.stock).toBeCloseTo(got)
  expect(k.kick).toBeGreaterThan(0)
  for (let i = 0; i < 3; i++) fill(FEEL, k, 1)
  expect([k.stock, k.charge]).toEqual([2, 1])
  // lighting one makes room for the gauge that was waiting; holding the button lights no second one
  hold(k, { ...GO, fire: true }, 30)
  expect([k.stock, k.charge]).toEqual([2, 0])
  // the short burst stays much weaker than a booster
  expect(FEEL.burst[1] * (FEEL.burstTop - 1)).toBeLessThan((FEEL.boost * (FEEL.boostTop - 1)) / 3)
})

test('a tap on drift gives nothing', () => {
  const k = hold(onRoad(), GO, 100)
  hold(k, { ...GO, steer: 10, drift: true }, 12)
  hold(k, GO, 1)
  expect(k.kick).toBe(0)
})

test('tapping drift down a straight, however quickly, fills nothing', () => {
  for (const beat of [3, 6, 10, 16, 24]) {
    const k = hold(onRoad(), GO, 60)
    for (let n = 0; n < 60 * 4; n++) { Object.assign(k, { x: 60, z: -4 }); step(FEEL, k, { ...GO, steer: n % (beat * 4) < beat * 2 ? 5 : -5, drift: n % beat < beat / 2 }) }
    expect([beat, k.stock, k.charge < 0.05]).toEqual([beat, 0, true])
  }
})
