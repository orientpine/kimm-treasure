import * as THREE from 'three'
import { expect, test } from 'bun:test'
import { campus, heightAt, inPoly } from '../shared/campus'
import { STOPS } from '../shared/course'
import { FEEL, IDLE, spawn, speedOf, step, type Feel, type Input, type Kart } from '../shared/kart'
import { paved, room } from '../shared/land'
import { FEELS, MACHINES } from '../shared/machines'
import { pilot } from '../shared/pilot'
import { readRun, rerun, writeRun } from '../shared/tape'
import { Ways } from '../shared/way'
import { Shove } from '../src/kart/shove'
import { shine } from '../src/kart/gifts'

const GO: Input = { ...IDLE, gas: 1 }, [maglev, humanoid, wheelchair, cleaner, excavator, tractor, forklift, walker] = FEELS
/** The same machine without its gift. */
const plain = FEELS.map((f, i) => ({ ...f, ...Object.fromEntries(Object.keys(MACHINES[i].rule).map(k => [k, FEEL[k as keyof Feel]])) }) as Feel)
const at = (x: number, z: number, a: number, v: number): Kart => ({ ...spawn(), x, z, a, vx: Math.cos(a) * v, vz: -Math.sin(a) * v })
const on = (f: Feel, k: Kart, i: Input, ticks: number) => { for (let n = 0; n < ticks; n++) step(f, k, i); return k }

test('every machine has one gift, and no two change the same rule', () => {
  const rules = MACHINES.flatMap(m => Object.keys(m.rule))
  expect(new Set(rules).size).toBe(rules.length)
  for (const m of MACHINES) { expect(Object.keys(m.rule).length).toBeGreaterThan(0); expect(Object.keys(m.rule).filter(k => k in m.tune)).toEqual([]) }
})

test('each gift does what the page says', () => {
  // open grass, big enough to drive on for a second
  let lawn: [number, number, number] | null = null
  for (let x = -250; x < 250 && !lawn; x += 4) for (let z = -300; z < 250 && !lawn; z += 4) for (let a = 0; a < 6; a += 0.5) if (inPoly(x, z, campus.bound) && !campus.buildings.some(b => inPoly(x, z, b.poly)) && Array.from({ length: 16 }, (_, i) => [x + Math.cos(a) * i * 2, z - Math.sin(a) * i * 2]).every(([p, q]) => !paved(p, q) && room(p, q, 3) >= 3)) { lawn = [x, z, a]; break }
  const crossing = (f: Feel) => speedOf(on(f, at(...lawn!, f.top), GO, 45)) / f.top
  expect(crossing(maglev)).toBeGreaterThan(0.9)
  expect(crossing(plain[0])).toBeLessThan(0.7)

  const wall = campus.buildings.map(b => b.poly).flatMap(p => p.map((a, i) => [a, p[(i + 1) % p.length]] as const)).find(([a, b]) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l > 30 && [6, 12].every(d => room((a[0] + b[0]) / 2 + ((b[1] - a[1]) / l) * d, (a[1] + b[1]) / 2 - ((b[0] - a[0]) / l) * d, 3) >= 3) })!
  const [a, b] = wall, l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l
  const crash = (f: Feel) => speedOf(on(f, at((a[0] + b[0]) / 2 + nx * 8, (a[1] + b[1]) / 2 + nz * 8, Math.atan2(nz, -nx) + 0.5, 20), GO, 40))
  expect(crash(humanoid)).toBeGreaterThan(crash(plain[1]) + 3)

  const burns = (f: Feel) => { const k = at(60, -4, 0.45, 20); k.stock = 1; step(f, k, { ...GO, fire: true }); let n = 0; while (k.boost > 0 && n < 400) { Object.assign(k, { x: 60, z: -4 }); step(f, k, GO); n++ } return n / 60 }
  expect(burns(wheelchair)).toBeGreaterThan(burns(plain[2]) + 0.6)

  const filled = (f: Feel) => { const k = at(60, -4, 0.45, 20); for (let n = 0; n < 300; n++) { Object.assign(k, { x: 60, z: -4 }); step(f, k, GO) } return k.charge }
  expect(filled(cleaner)).toBeGreaterThan(0.2)
  expect(filled(plain[3])).toBe(0)

  const [cx, cz] = campus.cars.find(([x, z]) => room(x + 7, z, 3, true) >= 3 && room(x, z, 3, true) >= 3 && room(x - 7, z, 3, true) >= 3)!
  const past = (f: Feel) => on(f, at(cx - 6, cz, 0, 18), GO, 30).x - cx
  expect(past(excavator)).toBeGreaterThan(1)
  expect(past(plain[4])).toBeLessThan(0)

  const pull = (f: Feel) => speedOf(on(f, at(60, -4, 0.45, 0), GO, 40))
  expect(pull(tractor)).toBeGreaterThan(pull(plain[5]) * 1.3)

  const round = (f: Feel) => { const k = at(60, -4, 0.45, f.top); for (let n = 0; n < 40; n++) { Object.assign(k, { x: 60, z: -4 }); step(f, k, { ...GO, steer: 15 }) } return speedOf(k) }
  expect(round(forklift)).toBeGreaterThan(round(plain[6]) + 1)

  const kicked = (f: Feel) => { const k = at(60, -4, 0.45, 22); k.drift = 1; k.slid = 0.4; k.held = 1; step(f, k, GO); return k.kick }
  expect(kicked(walker)).toBeGreaterThan(kicked(plain[7]) + 0.4)
})

test('the sign of a gift never flickers: once lit it stays for 0.9 s, and a pause under 0.6 s does not put it out', () => {
  for (const hz of [30, 60, 120]) {
    const dt = 1 / hz, lit = (uses: boolean[]) => { let left = -1; return uses.map(on => (left = shine(left, on, dt)) > 0) }, seconds = (s: number, on: boolean) => Array<boolean>(Math.round(s * hz)).fill(on)
    const once = lit([true, ...seconds(2, false)])
    expect(once.indexOf(false) * dt).toBeGreaterThanOrEqual(0.9)
    expect(once.indexOf(false) * dt).toBeLessThan(1)
    expect(lit([...seconds(3, true), ...seconds(0.55, false), true]).every(Boolean)).toBe(true)
    expect(lit([...seconds(3, true), ...seconds(0.7, false)]).at(-1)).toBe(false)
    // used again just as it goes out: dark for long enough to be seen as off
    const again = lit([true, ...seconds(0.92, false), ...seconds(1, true)]), out = again.indexOf(false)
    expect((again.indexOf(true, out) - out) * dt).toBeGreaterThanOrEqual(0.29)
  }
})

test('a run only counts for the machine it was driven with', () => {
  const ways = new Ways(2, 1), k = spawn(), tape: Input[] = []
  while (k.lap < STOPS.length && tape.length < 12_000) { const i = pilot(ways, maglev, k); tape.push(i); step(maglev, k, i) }
  expect(rerun({ kind: 0, tape })).toBe(tape.length)
  for (const kind of [1, 2, 3, 4, 5, 6, 7]) expect(rerun({ kind, tape })).toBeNull()
  expect(readRun(writeRun({ kind: 0, tape }), 12_000)?.kind).toBe(0)
  for (const bad of ['', '8!1.f0', '1.f0', '!1.f0', 'x!1.f0']) expect(readRun(bad, 100)).toBeNull()
})

test('driven wildly, no machine ends up inside a house or off the grounds', () => {
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const f of FEELS) for (let run = 0; run < 12; run++) {
    const k = spawn()
    let i: Input = GO
    for (let t = 0; t < 60 * 40; t++) {
      if (t % 25 === 0) i = { steer: Math.round(rnd() * 30 - 15), gas: rnd() < 0.88 ? 1 : -1, drift: rnd() < 0.2, fire: rnd() < 0.3, back: false }
      step(f, k, i)
      if (t % 30 === 0 && campus.buildings.some(b => inPoly(k.x, k.z, b.poly))) throw new Error(`inside a house at ${k.x}, ${k.z}`)
      if (Math.abs(k.x) > 330 || k.z < -400 || k.z > 310) throw new Error(`gone at ${k.x}, ${k.z}`)
    }
  }
})

test('a digger knocks a parked car away once, never into a house, leaves it alone while standing, and all are back for the next race', () => {
  const cars = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), campus.cars.length), to = new THREE.Matrix4(), scene = new THREE.Scene()
  scene.add(cars); cars.userData.cars = true
  campus.cars.forEach(([x, z], i) => cars.setMatrixAt(i, to.makeTranslation(x, heightAt(x, z), z)))
  const home = Float32Array.from(cars.instanceMatrix.array), shove = new Shove(scene)
  campus.cars.forEach(([x, z], i) => {
    const vx = Math.cos(i * 2.4) * 24, vz = Math.sin(i * 2.4) * 24
    // the second time it is still in the air
    expect([shove.touch(x, z, vx, vz), shove.touch(x, z, vx, vz)]).toEqual([true, false])
    for (let n = 0; n < 60; n++) shove.update(1 / 30)
    cars.getMatrixAt(i, to)
    const nx = to.elements[12], nz = to.elements[14]
    if (Math.hypot(nx - x, nz - z) > 0.1) expect(campus.buildings.some(b => inPoly(nx, nz, b.poly))).toBe(false)
    expect(shove.touch(nx, nz, 0, 0)).toBe(false)
    shove.reset()
  })
  expect(Float32Array.from(cars.instanceMatrix.array)).toEqual(home)
})

test('a car that is hit always makes way, and hardly ever onto another one', () => {
  let onto = 0
  campus.cars.forEach(([x, z], id) => {
    const s = new Shove(new THREE.Scene())
    s.touch(x, z, 12, 0)
    const { moved } = s as unknown as { moved: Map<number, { dx: number; dz: number }> }, { dx, dz } = moved.get(id)!
    expect(Math.hypot(dx, dz)).toBeGreaterThan(1)
    if (campus.cars.some(([a, b], i) => i !== id && Math.hypot(a + (moved.get(i)?.dx ?? 0) - x - dx, b + (moved.get(i)?.dz ?? 0) - z - dz) < 2.2)) onto++
  })
  // where there is no free place at all it lands on another car rather than staying in the way
  expect(onto / campus.cars.length).toBeLessThan(0.02)
})
