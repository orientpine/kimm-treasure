import { campus, doorOf, type Pt } from './campus'
import { blocked, course, DOOR_R, HUNT_MS, KINDS, PICK_R, SPEED, type Mode, type Sealed } from './rules'

const TOLERANCE = 1.04
const SLACK_M = 0.8
const WALL_SLACK = 0.35
export type Item = { id: number; x: number; z: number; kind: number }
export type Event = { t: 'pass'; i: number; ms: number } | { t: 'got'; item: Item } | { t: 'done' } | { t: 'cheat'; why: string }

const closest = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az, len = dx * dx + dz * dz
  const k = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len)) : 0
  return { d: Math.hypot(px - ax - dx * k, pz - az - dz * k), k }
}

/** One run, stepped live in the browser and stepped again from the trace on the server, so both reach the same result. */
export class Run {
  t = 0
  x: number
  z: number
  next = 1
  score = 0
  found = 0
  ms = 0
  done = false
  readonly stops: Pt[]
  private taken = new Set<number>()
  private budget = 0

  constructor(readonly mode: Mode, public items: Item[] = []) {
    this.stops = (course(mode)?.stops ?? ['GATE']).map(doorOf)
    ;[this.x, this.z] = this.stops[0]
  }

  has(id: number) { return this.taken.has(id) }

  /** t is milliseconds since the start signal. */
  step(t: number, x: number, z: number): Event[] {
    if (this.done) return []
    if (![t, x, z].every(Number.isFinite) || t < this.t) return [{ t: 'cheat', why: 'clock' }]
    const hunt = this.mode === 'hunt', ax = this.x, az = this.z, from = this.t, d = Math.hypot(x - ax, z - az)
    const budget = Math.min(SPEED * 1.5, this.budget + ((t - from) / 1000) * SPEED * TOLERANCE)
    if (d > budget + SLACK_M) return [{ t: 'cheat', why: 'speed' }]
    const n = Math.max(1, Math.ceil(d / 0.8))
    for (let i = 1; i <= n; i++) if (blocked(ax + ((x - ax) * i) / n, az + ((z - az) * i) / n, -WALL_SLACK)) return [{ t: 'cheat', why: 'wall' }]
    this.budget = budget - d; this.t = t; this.x = x; this.z = z
    const out: Event[] = []
    if (hunt) {
      if (from < HUNT_MS) for (const item of this.items) {
        if (this.taken.has(item.id) || closest(item.x, item.z, ax, az, x, z).d > PICK_R) continue
        this.taken.add(item.id)
        this.found++
        this.score += KINDS[item.kind].points
        out.push({ t: 'got', item })
      }
      if (t >= HUNT_MS || this.found === KINDS.reduce((a, k) => a + k.count, 0)) { this.done = true; this.ms = Math.min(t, HUNT_MS); out.push({ t: 'done' }) }
      return out
    }
    const [sx, sz] = this.stops[this.next], hit = closest(sx, sz, ax, az, x, z)
    if (hit.d > DOOR_R) return out
    const ms = Math.round(from + (t - from) * hit.k)
    out.push({ t: 'pass', i: this.next, ms })
    if (++this.next === this.stops.length) { this.done = true; this.ms = ms; out.push({ t: 'done' }) }
    return out
  }
}

/** Trace text: "dt,dx,dz;" in ms and cm, each relative to the sample before. */
export class Trace {
  text = ''
  private t = 0
  private x: number
  private z: number
  constructor(start: Pt) { this.x = Math.round(start[0] * 100); this.z = Math.round(start[1] * 100) }

  add(t: number, x: number, z: number) {
    const T = Math.round(t), X = Math.round(x * 100), Z = Math.round(z * 100)
    this.text += `${T - this.t},${X - this.x},${Z - this.z};`
    this.t = T; this.x = X; this.z = Z
  }
}

/** Steps a run with exactly what the trace will say. A step the run refuses is left out, or the server would refuse the whole run for it. */
export const record = (run: Run, trace: Trace, t: number, x: number, z: number): Event[] => {
  const at = [Math.round(t), Math.round(x * 100) / 100, Math.round(z * 100) / 100] as const, events = run.step(...at)
  if (events[0]?.t !== 'cheat') trace.add(...at)
  return events
}

export const readTrace = (text: string, start: Pt): [number, number, number][] => {
  let t = 0, x = Math.round(start[0] * 100), z = Math.round(start[1] * 100)
  return text.split(';').filter(Boolean).map(s => {
    const [dt, dx, dz] = s.split(',').map(Number)
    t += dt; x += dx; z += dz
    return [t, x / 100, z / 100]
  })
}

const CELL = 12
const hash = (s: string, seed: number) => {
  let h = seed ^ 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return (h ^ (h >>> 13)) >>> 0
}
const cellKey = (run: string, i: number, j: number) => `${run}/${i}/${j}`
const X0 = Math.min(...campus.bound.map(p => p[0])), Z0 = Math.min(...campus.bound.map(p => p[1]))

export const seal = (run: string, items: Item[]): Sealed => {
  const out: Sealed = {}
  for (const { id, x, z, kind } of items) {
    const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL), key = cellKey(run, i, j)
    const packed = ((Math.round((x - X0 - i * CELL) * 10) << 17) | (Math.round((z - Z0 - j * CELL) * 10) << 10) | (kind << 7) | id) >>> 0
    out[hash(key, 1).toString(36)] = (packed ^ hash(key, 2)) >>> 0
  }
  return out
}

/** Opens only the cells within reach metres of the player. */
export const unseal = (run: string, sealed: Sealed, x: number, z: number, reach: number): Item[] => {
  const out: Item[] = [], ci = Math.floor((x - X0) / CELL), cj = Math.floor((z - Z0) / CELL), n = Math.ceil(reach / CELL)
  for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) {
    const key = cellKey(run, i, j), v = sealed[hash(key, 1).toString(36)]
    if (v === undefined) continue
    const p = (v ^ hash(key, 2)) >>> 0
    const item = { id: p & 127, kind: (p >>> 7) & 7, x: X0 + i * CELL + ((p >>> 17) & 127) / 10, z: Z0 + j * CELL + ((p >>> 10) & 127) / 10 }
    if (Math.hypot(item.x - x, item.z - z) <= reach) out.push(item)
  }
  return out
}
/** Sealing keeps 10 cm, so the server scores with the same rounded spot the player sees. */
export const settle = (run: string, items: Item[]) => items.map(i => unseal(run, seal(run, [i]), i.x, i.z, 1)[0])
