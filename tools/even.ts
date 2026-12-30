/** How the machines compare: the best of many computer runs, and a simulated ordinary thumb that sees everything late and trembles. bun tools/even.ts [kind] [other numbers as JSON] prints both in seconds. */
import { spawn, speedOf, step, type Feel, type Input } from '../shared/kart'
import { STOPS } from '../shared/course'
import { feelOf, MACHINES } from '../shared/machines'
import { pilot } from '../shared/pilot'
import { along, Ways } from '../shared/way'
import { stick } from '../src/kart/stick'

const [only, at, runs = '24'] = process.argv.slice(2)
const chance = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const MOST = 60 * 220

const computer = (f: Feel, ways: Ways, seed: number) => {
  const rnd = chance(seed * 7919 + 13), wobble = rnd() * 4, k = spawn()
  let i = 0, aim = 0, sway = 0, slow = 0
  for (; k.lap < STOPS.length && i < MOST; i++) {
    const p = pilot(ways, f, k)
    if (i % 14 === 0) aim = (rnd() - 0.5) * wobble
    sway += (aim - sway) * 0.2
    slow = speedOf(k) < 1.5 ? slow + 1 : 0
    step(f, k, { ...p, steer: Math.max(-15, Math.min(15, Math.round(p.steer + sway))), back: slow === 90 })
  }
  return i / 60
}
/** late: ticks until the thumb answers; shake: how much it trembles. In a slide it steers by what the camera shows, which is mostly the way of travel. */
const thumb = (f: Feel, ways: Ways, seed: number, late: number, shake: number) => {
  const rnd = chance(seed * 7919 + 13), noise = () => rnd() + rnd() + rnd() + rnd() - 2, k = spawn(), seen: Input[] = []
  let i = 0, x = 0, y = 0, nx = 0, ny = 0, slow = 0
  for (; k.lap < STOPS.length && i < MOST; i++) {
    const p0 = pilot(ways, f, k), v = speedOf(k), px = k.x + (k.vx * late) / 60, pz = k.z + (k.vz * late) / 60, ahead = 5 + v * 0.62, to = along(ways.path(px, pz, k.lap, ahead + 6), ahead)
    const dx = to[0] - px, dz = to[1] - pz, slide = k.drift && v > 3 ? 0.75 : 0, nx1 = Math.cos(k.a), nz1 = -Math.sin(k.a), mx = nx1 + (k.vx / (v + 0.01) - nx1) * slide, mz = nz1 + (k.vz / (v + 0.01) - nz1) * slide, c = mx / Math.hypot(mx, mz), s = mz / Math.hypot(mx, mz), l = Math.hypot(dx, dz) + 0.01, off = (c * dz - s * dx) / l, aim = c * dx + s * dz < 0 ? Math.sign(off || 1) : off
    seen.push({ ...p0, steer: p0.gas < 0 ? p0.steer : Math.max(-15, Math.min(15, ((2 * Math.max(6, v) * aim) / ahead / 1.6) * 15)) })
    const p = seen[Math.max(0, seen.length - 1 - late)], want = Math.max(-1, Math.min(1, (p.steer / 15) * 1.1))
    if (i % 5 === 0) { nx = nx * 0.6 + noise() * shake; ny = ny * 0.6 + noise() * shake }
    const tx = p.gas < 0 ? want * 0.7 : want, ty = p.gas < 0 ? -0.85 : p.gas > 0 ? Math.max(0.34, Math.sqrt(Math.max(0, 1 - want * want)) * 0.95) : 0
    x += (tx + nx - x) * 0.3; y += (ty + ny - y) * 0.3
    slow = speedOf(k) < 1.5 && k.still <= 0 ? slow + 1 : 0
    step(f, k, { ...stick(x, y), drift: p.drift, fire: p.fire, back: slow === 100 })
  }
  return i / 60
}
const mid = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1]
for (const [kind, m] of MACHINES.entries()) {
  if (only !== undefined && Number(only) !== kind) continue
  const f = { ...feelOf(kind), ...JSON.parse(at ?? '{}') as Partial<Feel> }, soft = 1 / f.grass, short = new Ways(2, soft, f.ram), road = new Ways(2, soft * 2, f.ram)
  const quick = Array.from({ length: 40 }, (_, i) => computer(f, i % 2 ? short : road, i + 1)).sort((a, b) => a - b), hand = Array.from({ length: Number(runs) }, (_, i) => thumb(f, i % 2 ? short : road, i + 1, 13, 0.2))
  // the mean of the three best is steadier than the very best
  console.log([kind, m.name, f.top, ((quick[0] + quick[1] + quick[2]) / 3).toFixed(1), mid(quick).toFixed(1), mid(hand).toFixed(1), hand.filter(s => s * 60 >= MOST).length].join('\t'))
}
