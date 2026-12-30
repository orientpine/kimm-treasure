import type { Kart } from './kart'

/** Two to four people on the same course at the same moment. Everybody drives alone, by the usual rules; only places are passed round, so a slow line never costs anybody anything. */
export const SEATS = 4
/** From the word to go until the wheels may turn. */
export const LEAD_MS = 4000
/** After the first one is home the others have this long. */
export const REST_MS = 60_000
/** Ticks between two words of where a machine is. */
export const EVERY = 4
export const CODE = /^[A-HJ-NP-Z2-9]{4}$/

export type Member = { id: number; nick: string; kind: number; ready: boolean
  /** Whether the line to this phone stands. */
  here: boolean
  /** Took part in the race that runs or ran last. */
  raced: boolean
  /** Time home as the server found it by driving the run again. */
  ms: number | null }
/** From a phone. */
export type Say =
  | { t: 'open'; nick: string; kind: number }
  | { t: 'enter'; room: string; nick: string; kind: number }
  | { t: 'back'; key: string }
  | { t: 'set'; nick: string; kind: number; ready: boolean }
  | { t: 'home'; trace: string }
  | { t: 'ping'; at: number }
  | { t: 'bye' }
/** From the server. go is on its own clock, in ms, and 0 while nobody races. */
export type Hear =
  | { t: 'room'; code: string; you: number; key: string; go: number; list: Member[] }
  | { t: 'end' }
  | { t: 'pong'; at: number; now: number }
  | { t: 'no'; why: string }

/** Bytes that say where one machine is. */
export const SIZE = 13
export type Placed = { id: number; tick: number; x: number; y: number; z: number; a: number; drift: number; boost: boolean; kick: boolean; off: boolean; lap: number }
export const pack = (id: number, tick: number, k: Kart) => {
  const b = new Uint8Array(SIZE), d = new DataView(b.buffer)
  d.setUint8(0, id); d.setUint16(1, tick, true)
  ;[k.x, k.y, k.z].forEach((v, n) => d.setInt16(3 + n * 2, Math.round(Math.max(-400, Math.min(400, v)) * 80), true))
  d.setInt16(9, Math.round(k.a * 10_000), true)
  d.setUint8(11, (k.drift + 1) | (Number(k.boost > 0) << 2) | (Number(k.kick > 0) << 3) | (Number(k.off) << 4)); d.setUint8(12, k.lap)
  return b
}
export const unpack = (b: Uint8Array): Placed[] => {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), out: Placed[] = []
  for (let o = 0; o + SIZE <= b.byteLength; o += SIZE) { const f = d.getUint8(o + 11); out.push({ id: d.getUint8(o), tick: d.getUint16(o + 1, true), x: d.getInt16(o + 3, true) / 80, y: d.getInt16(o + 5, true) / 80, z: d.getInt16(o + 7, true) / 80, a: d.getInt16(o + 9, true) / 10_000, drift: Math.min(1, (f & 3) - 1), boost: !!(f & 4), kick: !!(f & 8), off: !!(f & 16), lap: d.getUint8(o + 12) }) }
  return out
}
/** Who is where in the end: by time home, then those still out in the order they are given. */
export const placing = <T extends { ms: number | null }>(list: T[]) => [...list].sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity) || 0)
