import { cos, sin, speedOf, type Feel, type Input, type Kart } from './kart'
import type { Track } from './course'
import { room } from './land'
import { along, type Ways } from './way'

/** The numbers in here were found by letting it race against itself. Drives by itself: after the finish, behind the menu, and wherever a run has to be compared with one. Follows the quickest way, brakes for what it cannot take, and drifts where the way turns for long enough to pay. */
export const pilot = (ways: Ways, f: Feel, k: Kart, track?: Track): Input => {
  const v = speedOf(k), near = 4.3 + v * 0.44, path = ways.path(k.x, k.z, k.lap, near + 14 + v * 1.5), cx = cos(k.a), cz = -sin(k.a)
  /** Sine-like measure of how far right of a direction a spot lies: -1 to 1, beyond a right angle full. */
  const right = (from: readonly [number, number], to: readonly [number, number], dx: number, dz: number) => { const x = to[0] - from[0], z = to[1] - from[1], l = Math.sqrt(x * x + z * z) + 1e-6, c = (dx * z - dz * x) / l; return (dx * x + dz * z) / l < 0 ? (c > 0 ? 1 : -1) : c }
  // sliding, it is the way it travels that has to meet the road; the nose points further in
  const [tx, tz] = k.drift && v > 3 ? [k.vx / v, k.vz / v] : [cx, cz]
  const here = [k.x, k.z] as const, aim = along(path, near), off = right(here, aim, tx, tz), l = Math.hypot(aim[0] - k.x, aim[1] - k.z) + 1e-6, ax = (aim[0] - k.x) / l, az = (aim[1] - k.z) / l
  const mid = along(path, near + 8 + v * 0.35), far = along(path, near + 14 + v * 1.4), bend = right(aim, mid, ax, az), later = right(aim, far, ax, az)
  /** Where the nose is with regard to the road further on: let go of a slide, a machine goes where it points. */
  const nose = right(here, mid, cx, cz)
  let steer = Math.max(-1, Math.min(1, off * 2.9)), drift = false
  if (k.drift) { drift = nose * k.drift > -0.45; steer = Math.max(-1, Math.min(1, off * 3.66 - k.drift * 0.6)) }
  else drift = v > f.top * 0.755 && k.air <= 0 && Math.abs(off) > 0.25 && off * bend > 0 && Math.abs(bend) > 0.417
  // nose against a wall, or already backing out: turn round on the way back
  const fwd = k.vx * cx + k.vz * cz
  /** Whether something stands within so many metres of the nose. */
  const shut = (metres: number) => { for (let d = 1.6; d <= metres; d += 0.8) if (room(k.x + cx * d, k.z + cz * d, 1, f.ram, track?.laid) < 1) return true; return false }
  if ((v < 3 && fwd > -0.5 && shut(1.6)) || (fwd < -0.5 && fwd > -7 && (Math.abs(off) > 0.35 || shut(6)))) return { steer: off > 0 ? -15 : 15, gas: -1, drift: false, fire: false, back: false }
  const sharp = Math.abs(off) + Math.abs(bend) * 0.7, gas = sharp > 1.08 && v > 10 ? -1 : sharp > 0.78 && v > 14 ? 0 : 1
  const fire = k.stock > 0 && !k.lit && !k.drift && k.boost <= 0 && k.air <= 0 && Math.abs(off) < 0.15 && Math.abs(bend) < 0.25 && Math.abs(later) < (k.stock === f.hold && k.charge > 0.6 ? 0.7 : 0.35)
  return { steer: Math.round(steer * 15) || 0, gas, drift, fire, back: false }
}
