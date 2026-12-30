import type { Pt } from './campus'
import type { Stop, Track } from './course'
import { IDLE, type Input, type Kart } from './kart'
import { lay, type Block } from './laid'

/** Two to four people at once on a course nobody has seen before. The server drives all machines and what it says goes; a phone drives them too, from the last word it got, so that nothing on the screen waits for the line. */
export const SEATS = 4
/** The one page and server that offer races among friends, until they join the contest's. */
export const DUEL_PATH = '/kimm-duel-test'
/** A line is closed with this when the same place was taken again from elsewhere, like a tab opened twice. */
export const MOVED = 4002
/** From the word to go until the wheels may turn. */
export const LEAD_MS = 4500
/** After the first one is home the others have this long. */
export const REST_MS = 60_000
/** Ticks the server stays behind the phones, so that what was pressed gets there before it is needed. */
export const BEHIND = 12
/** Ticks between two words of how things stand, and between two of what is pressed; the latter repeats the last ones in case some got lost or late. */
export const EVERY = 4, PRESS_EVERY = 3, AGAIN = 12
export const CODE = /^[A-HJ-NP-Z2-9]{4}$/

export type Member = { id: number; nick: string; kind: number; ready: boolean
  /** Whether the line to this phone stands. */
  here: boolean
  /** Took part in the race that runs or ran last, and as which one it came home; 0 when it did not. */
  raced: boolean; place: number; ms: number }
/** All a phone needs to know about a course. */
export type Plan = { start: Track['start']; slots: Pt[]; stops: Stop[]; blocks: Block[]; gone: number[] }
export const trackOf = (p: Plan) => ({ start: p.start, stops: p.stops, laid: lay(p.blocks, p.gone) })

/** From a phone. */
export type Say =
  | { t: 'open'; nick: string; kind: number }
  | { t: 'enter'; room: string; nick: string; kind: number }
  | { t: 'back'; key: string; set?: Extract<Say, { t: 'set' }> }
  | { t: 'set'; nick: string; kind: number; ready: boolean }
  | { t: 'ping'; at: number }
  | { t: 'bye' }
/** From the server. go is on its own clock, in ms, and 0 while nobody races; ends is when the last ones have to be home, and 0 until the first one is. plan comes once, with the word to go, and again to whoever returns. */
export type Hear =
  | { t: 'room'; code: string; you: number; key: string; go: number; ends: number; list: Member[] }
  | { t: 'plan'; go: number; plan: Plan; riders: { id: number; kind: number; slot: Pt }[] }
  | { t: 'gone'; cars: number[] }
  | { t: 'end' }
  | { t: 'pong'; at: number; now: number }
  | { t: 'no'; why: string }

/** What was pressed, one after the other, starting at a tick. */
export const packInputs = (from: number, list: Input[]) => {
  const b = new Uint8Array(2 + list.length * 2), d = new DataView(b.buffer)
  d.setUint16(0, from, true)
  list.forEach((i, n) => { b[2 + n * 2] = i.steer + 15; b[3 + n * 2] = (i.gas + 1) | (Number(i.drift) << 2) | (Number(i.fire) << 3) | (Number(i.back) << 4) })
  return b
}
export const unpackInputs = (b: Uint8Array): { from: number; list: Input[] } | null => {
  if (b.length < 4 || b.length > 2 + 2 * 120 || b.length % 2) return null
  const list: Input[] = []
  for (let o = 2; o < b.length; o += 2) { const steer = b[o] - 15, f = b[o + 1], gas = (f & 3) - 1; if (steer > 15 || gas > 1 || f > 31) return null; list.push({ steer, gas, drift: !!(f & 4), fire: !!(f & 8), back: !!(f & 16) }) }
  return { from: b[0] | (b[1] << 8), list }
}

/** Everything about a machine that its next step depends on, in the order it is sent. */
const NUMBERS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'a', 'charge', 'slid', 'yaw', 'loose', 'boost', 'kick', 'held', 'worth', 'flow', 'air', 'wasX', 'wasZ', 'safeX', 'safeZ', 'safeA', 'still'] as const satisfies readonly (keyof Kart)[]
const EACH = 8 + NUMBERS.length * 4
export type Told = { id: number; home: number; k: Kart; input: Input }
/** How all machines stand after a tick, on one page. */
export const packState = (tick: number, list: Told[]) => {
  const b = new Uint8Array(2 + list.length * EACH), d = new DataView(b.buffer)
  d.setUint16(0, tick, true)
  list.forEach(({ id, home, k, input }, n) => {
    const o = 2 + n * EACH
    d.setUint8(o, id); d.setUint16(o + 1, home, true); d.setUint8(o + 3, k.lap)
    d.setUint8(o + 4, (k.drift + 1) | (k.stock << 2) | (Number(k.armed) << 4) | (Number(k.lit) << 5) | (Number(k.off) << 6))
    d.setUint8(o + 5, input.steer + 15); d.setUint8(o + 6, (input.gas + 1) | (Number(input.drift) << 2) | (Number(input.fire) << 3))
    NUMBERS.forEach((v, i) => d.setFloat32(o + 8 + i * 4, k[v], true))
  })
  return b
}
export const unpackState = (b: Uint8Array): { tick: number; list: Told[] } => {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), list: Told[] = []
  for (let o = 2; o + EACH <= b.byteLength; o += EACH) {
    const f = d.getUint8(o + 4), p = d.getUint8(o + 6), k = { drift: (f & 3) - 1, stock: (f >> 2) & 3, armed: !!(f & 16), lit: !!(f & 32), off: !!(f & 64), lap: d.getUint8(o + 3), hit: 0, edge: false, land: 0, spark: 0 } as unknown as Kart
    NUMBERS.forEach((v, i) => { k[v] = d.getFloat32(o + 8 + i * 4, true) })
    list.push({ id: d.getUint8(o), home: d.getUint16(o + 1, true), k, input: { ...IDLE, steer: d.getUint8(o + 5) - 15, gas: (p & 3) - 1, drift: !!(p & 4), fire: !!(p & 8) } })
  }
  return { tick: d.getUint16(0, true), list }
}
