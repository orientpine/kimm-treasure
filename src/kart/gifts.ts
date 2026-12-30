import { heightAt } from '../../shared/campus'
import { speedOf, type Feel, type Input, type Kart } from '../../shared/kart'
import type { Avatar } from './avatar'
import type { Shove } from './shove'
import type { Sparkle } from './sparkle'

/** One small sign for each machine's gift, in the order of MACHINES. */
const SIGNS = [
  'M3 9h18M6 14c2 3 10 3 12 0M9 18c1 1.5 5 1.5 6 0', 'M12 4v7M12 11l-4 8M12 11l5 7M7 9l5-2 5 2M19 3v18', 'M12 5l2 3 4-1-1 4 3 2-3 2 1 4-4-1-2 3-2-3-4 1 1-4-3-2 3-2-1-4 4 1z', 'M4 8h10a3 3 0 1 0-3-3M4 12h14a3 3 0 1 1-3 3M4 16h7',
  'M3 12h9M9 8l4 4-4 4M16 6l5 3v7l-5 2z', 'M4 19l5-7 4 3 7-10M15 5h5v5', 'M6 20v-7a6 6 0 0 1 12 0M14 9l4 4 4-4', 'M3 19c3-10 9-12 18-12M16 3l5 4-5 4',
]
export const sign = (kind: number) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SIGNS[kind]}"/></svg>`

/** How much longer the sign of a gift shines, in s; below zero, for how long it has been out. Once lit it stays for 0.9 s, a pause of less than 0.6 s between two uses does not put it out, and once out it rests for 0.3 s: a sign that flickers cannot be read. */
export const shine = (left: number, on: boolean, dt: number) => (on && (left > 0 || left <= -0.3) ? Math.max(left - dt, left > 0 ? 0.6 : 0.9) : left - dt)

const GLOW = [1, 0.72, 0.18] as const, CORE = [1, 0.97, 0.78] as const
/** What a gift at work looks like in the scene, for the two that had only their sign to show it. Only for the eye: it reads the race and changes nothing in it. */
export const show = (by: Avatar, f: Feel, shove: Shove, sparkle: Sparkle, dt: number) => {
  // the digger: sparks and dust where it meets a car, and its arm swings that way
  const side = shove.burst(sparkle), { k, kind, input } = by.racer
  if (side) by.swing = side
  // the forklift: its rear wheels at full lock scrub two short tracks of light on to the road
  if (kind !== 6 || k.air > 0 || !working(kind, f, k, input, false)) return
  // a spark is first seen in the next picture, so they are laid along the way the wheels take until then, close enough to be lines and not dots
  const fx = Math.cos(by.a), fz = -Math.sin(by.a), ahead = Math.min(dt, 0.05), n = Math.min(12, Math.ceil((Math.hypot(k.vx, k.vz) * ahead) / 0.12))
  for (let s = -1; s <= 1; s += 2) for (let i = 1; i <= n; i++) {
    const x = by.x - fx * 0.64 - fz * 0.54 * s + (k.vx * ahead * i) / n, z = by.z - fz * 0.64 + fx * 0.54 * s + (k.vz * ahead * i) / n
    sparkle.add(x, by.y + 0.08, z, 0, 0, 0, GLOW, 0.5, 0.32, 0.12, 0.7); sparkle.add(x, by.y + 0.1, z, 0, 0, 0, CORE, 1, 0.14, 0.12, 0.7)
  }
}

/** Whether the gift is at work right now. shoved: a parked car has just been pushed aside. */
export const working = (kind: number, f: Feel, k: Kart, i: Input, shoved: boolean) => {
  const v = speedOf(k)
  switch (kind) {
    case 0: return v > 6 && (k.off || heightAt(k.x + Math.cos(k.a) * 3, k.z - Math.sin(k.a) * 3) - heightAt(k.x, k.z) > 0.15)
    case 1: return k.hit > 1
    case 2: return k.boost > 0
    case 3: return v > 5 && k.charge < 1
    case 4: return shoved
    case 5: return i.gas > 0 && v < f.top * 0.75
    case 6: return Math.abs(i.steer) > 8 && v > f.bend && !k.drift
    default: return k.kick > 0
  }
}
