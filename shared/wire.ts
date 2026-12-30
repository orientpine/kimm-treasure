import type { Input, Kart } from './kart'
import type { Happening } from './race'

/** Bytes one kart takes on the wire. */
export const SIZE = 27
const byte = (v: number) => Math.max(0, Math.min(255, Math.ceil(v * 60)))

export const pack = (id: number, tick: number, k: Kart, i: Input) => {
  const b = new Uint8Array(SIZE), d = new DataView(b.buffer)
  d.setUint8(0, id); d.setUint16(1, tick, true)
  ;[k.x, k.y, k.z].forEach((v, n) => d.setInt16(3 + n * 2, Math.round(v * 80), true))
  ;[k.vx, k.vy, k.vz].forEach((v, n) => d.setInt16(9 + n * 2, Math.round(Math.max(-150, Math.min(150, v)) * 200), true))
  d.setInt16(15, Math.round(k.a * 10_000), true)
  d.setUint8(17, (k.drift + 1) | (Number(k.held) << 2) | (Number(k.armed) << 3) | (Number(k.trick) << 4) | (Number(k.off) << 5) | (Number(i.drift) << 6) | (Number(i.brake) << 7))
  d.setInt8(18, i.steer)
  ;[k.charge, k.boost, k.stun, k.air].forEach((v, n) => d.setUint8(19 + n, byte(v)))
  d.setUint16(23, k.at, true); d.setInt8(25, k.lap); d.setUint8(26, k.stock | (Number(k.kick > 0) << 2))
  return b
}
export type Placed = { id: number; tick: number; k: Kart; input: Input }
export const unpack = (b: Uint8Array): Placed[] => {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), out: Placed[] = []
  for (let o = 0; o + SIZE <= b.byteLength; o += SIZE) {
    const p = (n: number, s: number) => d.getInt16(o + n, true) / s, f = d.getUint8(o + 17), t = (n: number) => d.getUint8(o + n) / 60
    out.push({ id: d.getUint8(o), tick: d.getUint16(o + 1, true), input: { steer: d.getInt8(o + 18), drift: !!(f & 64), brake: !!(f & 128), use: false, fire: false }, k: { x: p(3, 80), y: p(5, 80), z: p(7, 80), vx: p(9, 200), vy: p(11, 200), vz: p(13, 200), a: p(15, 10_000), drift: (f & 3) - 1, held: !!(f & 4), armed: !!(f & 8), trick: !!(f & 16), off: !!(f & 32), charge: t(19), slid: 0, stock: d.getUint8(o + 26) & 3, boost: t(20), kick: d.getUint8(o + 26) & 4 ? 0.1 : 0, lit: false, stun: t(21), air: t(22), at: d.getUint16(o + 23, true), lap: d.getInt8(o + 25), jam: 0, gone: 0, hit: 0, land: 0, spark: 0 } })
  }
  return out
}

export type Entry = { id: number; nick: string; kind: number; slot: number; human: boolean }
/** From a phone. */
export type Say = { t: 'join'; course: string; nick: string; kind: number } | { t: 'ping'; at: number } | { t: 'back'; key: string; why: string } | { t: 'did'; list: Happening[] }
/** From the server. now and go are on the server's clock, in ms. */
export type Hear = { t: 'pong'; at: number; now: number } | { t: 'lobby'; people: number; left: number } | { t: 'back' } | { t: 'start'; you: number; key: string; seed: number; go: number; now: number; list: Entry[] } | { t: 'did'; list: Happening[] } | { t: 'left'; id: number } | { t: 'end' }
