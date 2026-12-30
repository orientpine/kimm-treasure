import { spawn, step, TICK, type Input } from './kart'
import { feelOf, FEELS } from './machines'
import { digest } from './rules'
import { campus } from './campus'
import { START, STOPS } from './course'
import { outlines, posts } from './obstacles'
import sheet from './paved.json'

/** Raise when kart.ts or land.ts treats the same input differently: older pages must not mix with a newer server. */
const PHYSICS = 14
/** Names the exact rules of driving. A tape only means something together with them. */
export const RULES = digest(PHYSICS + JSON.stringify([FEELS, START, STOPS, campus, sheet.runs, [...posts(), ...outlines().flat()].map(p => p.map(v => Math.round(v * 1000)))]))

/** What was pressed, tick by tick, as run lengths: count, then steering and buttons in two signs. */
export const writeTape = (tape: Input[]) => {
  let out = '', last = '', n = 0
  for (const i of tape) { const k = (i.steer + 15).toString(36) + (Number(i.drift) | (Number(i.fire) << 1) | (Number(i.back) << 2) | ((i.gas + 1) << 3)).toString(36); if (k === last) n++; else { if (n) out += n.toString(36) + '.' + last + ','; last = k; n = 1 } }
  return n ? out + n.toString(36) + '.' + last : out
}
/** Null when it is not a tape or longer than most ticks. */
export const readTape = (text: string, most: number): Input[] | null => {
  const out: Input[] = []
  for (const part of text.split(',')) {
    const m = /^([0-9a-z]{1,4})\.([0-9a-u])([0-9a-n])$/.exec(part)
    if (!m) return null
    const n = parseInt(m[1], 36), steer = parseInt(m[2], 36) - 15, b = parseInt(m[3], 36)
    if (!n || out.length + n > most) return null
    for (let i = 0; i < n; i++) out.push({ steer, gas: (b >> 3) - 1, drift: !!(b & 1), fire: !!(b & 2), back: !!(b & 4) })
  }
  return out
}
/** A whole run: which machine, and what was pressed. */
export type Run = { kind: number; tape: Input[] }
export const writeRun = (r: Run) => `${r.kind}!${writeTape(r.tape)}`
export const readRun = (text: string, most: number): Run | null => {
  const kind = '01234567'.indexOf(text[0] || '-'), tape = text[1] === '!' && kind >= 0 ? readTape(text.slice(2), most) : null
  return tape && { kind, tape }
}
export const msOf = (ticks: number) => Math.round(ticks * TICK * 1000)

/** Ticks between two points of a ghost's path. */
export const PACE = 6
/** Where a run went, for drawing it as a ghost. What was pressed cannot be read back from this. */
export const pathOf = ({ kind, tape }: Run) => {
  const f = feelOf(kind), k = spawn(), out: string[] = []
  tape.forEach((i, n) => { if (n % PACE === 0) out.push([k.x * 20, k.y * 20, k.z * 20, k.a * 100, k.drift + 1 + (k.boost > 0 ? 3 : 0)].map(v => Math.round(v).toString(36)).join(' ')); step(f, k, i) })
  return `${kind}!${out.join(',')}`
}
export type Spot = { x: number; y: number; z: number; a: number; drift: number; boost: boolean }
export const readPath = (text: string): { kind: number; spots: Spot[] } => ({ kind: Number(text[0]) || 0, spots: text.slice(2).split(',').map(p => { const [x, y, z, a, f] = p.split(' ').map(v => parseInt(v, 36)); return { x: x / 20, y: y / 20, z: z / 20, a: a / 100, drift: (f % 3) - 1, boost: f > 2 } }).filter(s => Number.isFinite(s.x + s.y + s.z + s.a)) })

/** At most this many prints are kept of one run, so a run can never take more than a few kilobytes. */
const PRINTS = 1024
/** Every three moves in a row, with how long each was held, as sorted hashes. Of a long run only the smallest are kept: the same ones for any two runs that share them. */
export const movesOf = (text: string) => {
  const p = text.split(','), all = new Set<number>()
  for (let i = 2; i < p.length; i++) { let h = 2166136261; for (const c of `${p[i - 2]} ${p[i - 1]} ${p[i]}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; all.add(Math.imul(h, 2246822519) >>> 0) }
  return Uint32Array.from(all).sort().slice(0, PRINTS)
}
/** Two people share up to a quarter of these on the same road; a copy shares most, wherever it was nudged or shifted. */
export const sameHand = (a: Uint32Array, b: Uint32Array) => {
  // beyond the last print of a cut-off run nothing is known about it
  const end = Math.min(a.length < PRINTS ? Infinity : a[a.length - 1], b.length < PRINTS ? Infinity : b[b.length - 1])
  let i = 0, j = 0, same = 0
  while (i < a.length && j < b.length && a[i] <= end && b[j] <= end) { if (a[i] === b[j]) { same++; i++; j++ } else if (a[i] < b[j]) i++; else j++ }
  while (i < a.length && a[i] <= end) i++
  while (j < b.length && b[j] <= end) j++
  const few = Math.min(i, j)
  return few > 8 && same > few * 0.45
}

/** Drives a run again, with the rules of its machine. Ticks to the finish, or null when it never gets there. */
export const rerun = ({ kind, tape }: Run) => {
  const f = feelOf(kind), k = spawn()
  for (let i = 0; i < tape.length; i++) { step(f, k, tape[i]); if (k.lap >= STOPS.length) return i + 1 }
  return null
}
