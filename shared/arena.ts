import { campus } from './campus'
import type { Track } from './course'
import { IDLE, spawn, speedOf, step, type Input, type Kart } from './kart'
import { FIRST, type Block } from './laid'
import { touch } from './land'
import { FEELS } from './machines'

/** How hard each machine is to push, in the order of MACHINES. Found by letting them race each other (tools/duels.ts). */
export const WEIGHT = [0.35, 0.7, 1, 1.2, 1.5, 1.3, 1.3, 1.2]
/** What is left of its top speed among friends, where blocked roads make some gifts worth more than against the clock. Found the same way. */
export const PACE = [0.95, 0.97, 1.005, 1.005, 1, 0.995, 1.015, 1.02]
/** A machine's numbers in a race among friends. */
export const feelAmong = (kind: number) => ({ ...FEELS[kind], top: FEELS[kind].top * PACE[kind] })
/** Two machines closer than this, in metres, touch. */
const CLOSE = 2
/** How much two bounce off each other; what a burning booster adds, in m/s; and the most one touch may change. */
const BOUNCE = 0.45, RAM = 6, MOST = 13
/** In place of a tick of coming home: its driver left the room. */
export const OUT = 65_535
export type Rider = { id: number; kind: number; k: Kart; input: Input
  /** Tick on which it came home, OUT, or 0. Either way it touches nobody any more and comes to a stop. */
  home: number
  /** Ticks since it was last pushed, for sound and pictures. */
  pushed: number }

/** Pushes two machines apart: the heavier gives way less, and one that is boosting hits harder. True when they met at speed. */
const shoulder = (a: Rider, b: Rider) => {
  const p = a.k, q = b.k
  let nx = q.x - p.x, nz = q.z - p.z
  const d = Math.sqrt(nx * nx + nz * nz)
  if (d >= CLOSE || Math.abs(p.y - q.y) > 2) return false
  if (d < 1e-6) { nx = 1; nz = 0 } else { nx /= d; nz /= d }
  const ia = 1 / WEIGHT[a.kind], ib = 1 / WEIGHT[b.kind], sum = ia + ib, apart = Math.min(0.4, CLOSE - d) / sum
  p.x -= nx * apart * ia; p.z -= nz * apart * ia; q.x += nx * apart * ib; q.z += nz * apart * ib
  const va = p.vx * nx + p.vz * nz, vb = q.vx * nx + q.vz * nz, into = va - vb
  if (into <= 0) return false
  const both = ((1 + BOUNCE) * into) / sum, hitA = q.boost > 0 && vb < -4 ? RAM : 0, hitB = p.boost > 0 && va > 4 ? RAM : 0
  const da = Math.min(MOST, both * ia + hitA * ia), db = Math.min(MOST, both * ib + hitB * ib)
  p.vx -= nx * da; p.vz -= nz * da; q.vx += nx * db; q.vz += nz * db
  // the wheels let go for a moment, so a push is felt, and they hold again within half a second
  if (into > 2) { p.loose = Math.max(p.loose, 0.8); q.loose = Math.max(q.loose, 0.8) }
  return into > 2
}

/** One race among friends. The server runs it and what it says goes. */
export class Arena {
  tick = 0
  private feels = FEELS.map((_, i) => feelAmong(i))
  riders: Rider[] = []
  constructor(readonly track: Track, readonly blocks: Block[]) {}
  add(id: number, kind: number, slot: [number, number]) {
    const k = spawn(this.track)
    k.x = k.safeX = slot[0]; k.z = k.safeZ = slot[1]
    const r: Rider = { id, kind, k, input: IDLE, home: 0, pushed: 99 }
    this.riders.push(r)
    return r
  }
  /** One sixtieth of a second. Returns who came home and which cars were pushed away. */
  step() {
    const came: Rider[] = [], shoved: number[] = [], { laid, stops } = this.track
    this.tick++
    for (const r of this.riders) {
      const f = this.feels[r.kind], after = r.home === OUT ? 99 : this.tick - r.home
      r.pushed++
      step(f, r.k, r.home ? { ...IDLE, gas: after > 40 && speedOf(r.k) > 1 ? -1 : 0 } : r.input, this.track)
      if (!r.home && r.k.lap >= stops.length) { r.home = this.tick; came.push(r) }
      if (f.ram && laid) for (const id of this.cars(r.k)) if (!laid.gone.has(id)) { laid.gone.add(id); shoved.push(id) }
    }
    // whoever is home is out of everybody's way
    const on = this.riders.filter(r => !r.home && r.k.still <= 0)
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) if (shoulder(on[i], on[j])) on[i].pushed = on[j].pushed = 0
    // walls have the last word
    for (const r of on) for (let n = 0; n < 2; n++) touch(r.k.x, r.k.z, 1, (nx, nz, deep) => { r.k.x += nx * deep; r.k.z += nz * deep }, this.feels[r.kind].ram, laid)
    return { came, shoved }
  }
  private *cars(k: Kart) {
    for (const [i, [x, z]] of campus.cars.entries()) if ((x - k.x) * (x - k.x) + (z - k.z) * (z - k.z) < 6.8) yield i
    for (const [i, b] of this.blocks.entries()) if (b.kind === 'car' && (b.x - k.x) * (b.x - k.x) + (b.z - k.z) * (b.z - k.z) < 6.8) yield FIRST + i
  }
}
