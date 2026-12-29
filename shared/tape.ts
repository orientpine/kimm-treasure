import { FEEL, spawn, step, TICK, type Input } from './kart'
import { digest } from './rules'
import { tracks, type Track } from './tracks'

/** Raise when kart.ts moves differently for the same input: older pages must not mix with a newer server. */
const PHYSICS = 1
/** Names the exact rules of driving. A tape only means something together with them. */
export const RULES = digest(PHYSICS + JSON.stringify(FEEL) + JSON.stringify(tracks.map(t => [t.laps, t.ramps, t.line])))

/** What was pressed, tick by tick, as run lengths: count, then steering and buttons in two signs. */
export const writeTape = (tape: Input[]) => {
  let out = '', last = '', n = 0
  for (const i of tape) { const k = (i.steer + 15).toString(36) + (Number(i.drift) | (Number(i.brake) << 1)); if (k === last) n++; else { if (n) out += n.toString(36) + '.' + last + ','; last = k; n = 1 } }
  return n ? out + n.toString(36) + '.' + last : out
}
/** Null when it is not a tape or longer than most ticks. */
export const readTape = (text: string, most: number): Input[] | null => {
  const out: Input[] = []
  for (const part of text.split(',')) {
    const m = /^([0-9a-z]{1,4})\.([0-9a-u])([0-3])$/.exec(part)
    if (!m) return null
    const n = parseInt(m[1], 36), steer = parseInt(m[2], 36) - 15, b = Number(m[3])
    if (!n || out.length + n > most) return null
    for (let i = 0; i < n; i++) out.push({ steer, drift: !!(b & 1), brake: !!(b & 2), use: false })
  }
  return out
}
export const msOf = (ticks: number) => Math.round(ticks * TICK * 1000)

/** Ticks between two points of a ghost's path. */
export const PACE = 6
/** Where a run went, for drawing it as a ghost. What was pressed cannot be read back from this. */
export const pathOf = (t: Track, tape: Input[]) => {
  const k = spawn(t, 0), out: string[] = []
  tape.forEach((i, n) => { if (n % PACE === 0) out.push([k.x * 20, k.y * 20, k.z * 20, k.a * 100, k.drift + 1 + (k.boost > 0 ? 3 : 0)].map(v => Math.round(v).toString(36)).join(' ')); step(t, FEEL, k, i) })
  return out.join(',')
}
export type Spot = { x: number; y: number; z: number; a: number; drift: number; boost: boolean }
export const readPath = (text: string): Spot[] => text.split(',').map(p => { const [x, y, z, a, f] = p.split(' ').map(v => parseInt(v, 36)); return { x: x / 20, y: y / 20, z: z / 20, a: a / 100, drift: (f % 3) - 1, boost: f > 2 } }).filter(s => Number.isFinite(s.x + s.y + s.z + s.a))

/** Every three moves in a row, with how long each was held. Two people never share many; a copy shares most, wherever it was nudged or shifted. */
export const movesOf = (text: string) => { const p = text.split(','), out = new Set<string>(); for (let i = 2; i < p.length; i++) out.add(p[i - 2] + ' ' + p[i - 1] + ' ' + p[i]); return out }
export const sameHand = (a: Set<string>, b: Set<string>) => {
  const [few, many] = a.size < b.size ? [a, b] : [b, a]
  let same = 0
  for (const v of few) if (many.has(v)) same++
  return few.size > 8 && same > few.size * 0.3
}

/** Drives a tape again. Ticks to the finish, or null when it never gets there. */
export const rerun = (t: Track, tape: Input[]) => {
  const k = spawn(t, 0)
  for (let i = 0; i < tape.length; i++) { step(t, FEEL, k, tape[i]); if (k.lap >= t.laps) return i + 1 }
  return null
}
