import { cos, sin, type Feel, type Input, type Kart, speedOf } from './kart'
import { on, STEP, type Track } from './tracks'

/** How well a computer rival drives. line: metres off the centre it likes; skill: 0 to 1; aside: metres it moves over just now, to pass someone. */
export type Nature = { line: number; skill: number; aside?: number
  /** Which way it takes to a stop, by leg; the first one unless said. */
  way?: (leg: number) => number }

/** Steers for a computer rival: looks ahead along the road and drifts where it bends for long enough to pay. */
export const pilot = (t: Track, f: Feel, k: Kart, who: Nature): Input => {
  const here = t.ways[t.owner[k.at]], legs = t.legs[here.leg].ways, mine = legs[who.way?.(here.leg) ?? 0], from = mine === here || !mine ? k.at : (t.twins[k.at].find(i => t.ways[t.owner[i]] === mine) ?? k.at)
  const v = speedOf(k), ahead = Math.round((5 + v * 0.42) / STEP), road = (j: number) => t.line[on(t, from, j, who.way)], s = road(ahead)
  let bend = 0
  for (let j = 2; j < 2 + Math.round(26 / STEP); j++) bend += road(j).bend
  bend *= STEP
  // cut towards the inside of the coming corner, else keep to the own line
  const best = Math.max(-s.w * 0.62, Math.min(s.w * 0.62, Math.abs(bend) > 0.35 ? (bend > 0 ? -1 : 1) * s.w * 0.55 : who.line)), want = who.aside ? Math.max(-s.w * 0.85, Math.min(s.w * 0.85, best + who.aside)) : best
  const tx = s.x - s.dz * want - k.x, tz = s.z + s.dx * want - k.z, l = Math.sqrt(tx * tx + tz * tz) + 1e-6
  // sine of the angle to the target; positive means it lies to the right of the nose
  const cross = (cos(k.a) * tz + sin(k.a) * tx) / l, front = (cos(k.a) * tx - sin(k.a) * tz) / l
  const off = front < 0 ? (cross > 0 ? 1 : -1) : cross
  let steer = Math.max(-1, Math.min(1, off * 3.1)), drift = false
  if (k.drift) {
    // hold it while the road still bends that way and the nose has not swung past the target
    const into = off * k.drift
    drift = into > -0.3 && -bend * k.drift > 0.16
    steer = Math.max(-1, Math.min(1, off * 3.4))
  } else if (k.air > 0.2) drift = who.skill > 0.6 && !k.trick
  else drift = who.skill > 0.3 && Math.abs(bend) > 0.42 && v > f.top * 0.6 && -bend * off > 0 && Math.abs(off) > 0.1
  // a booster goes where the road stays straight for as long as it burns, sooner when no more can be saved
  let sharp = 0
  if (k.stock) for (let j = 1; j <= Math.round((f.boost * f.top * 1.25) / STEP); j++) sharp += Math.abs(road(j).bend) * STEP
  const fire = k.stock > 0 && !k.lit && !k.drift && k.boost <= 0 && k.air <= 0 && Math.abs(off) < 0.2 && sharp < (k.stock === f.hold && k.charge > 0.7 ? 0.7 : 0.4)
  return { steer: Math.round(steer * 15) || 0, drift, brake: false, use: false, fire }
}
