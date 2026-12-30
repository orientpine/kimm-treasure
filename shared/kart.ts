import { heightAt } from './campus'
import { SOLO, type Track } from './course'
import { paved, room, touch } from './land'

/**
 * How a kart moves. The same inputs give the same race on every phone and on the server, bit for bit, so a solo record is checked by driving it again.
 * That only holds while this file uses + - * /, comparisons and Math.sqrt: sin, atan2 and hypot may differ in the last digit between browsers.
 */
export const TICK = 1 / 60
/** Drop, in m/s, beyond which the wheels leave the ground. */
const LET_GO = 12
const G = 26, PI = 3.141592653589793, TAU = PI * 2
export const wrap = (a: number) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a }
export const sin = (a: number) => {
  let x = wrap(a)
  if (x > PI / 2) x = PI - x
  if (x < -PI / 2) x = -PI - x
  const q = x * x
  return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - q / 110)))))
}
export const cos = (a: number) => sin(a + PI / 2)
const len = (x: number, z: number) => Math.sqrt(x * x + z * z)
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** Numbers that decide how driving feels. Speeds in m/s, turns in rad/s, times in s. */
export type Feel = {
  top: number; accel: number; brake: number; coast: number; reverse: number
  /** Part of the top speed left on grass and earth. */
  grass: number
  /** Turning at full lock: standing-start and full-speed values. */
  turnSlow: number; turnFast: number
  /** Forward speed at which it turns fully; how fast, per s, the nose takes up a new turn; seconds until the wheels hold again after a drift. */
  pivot: number; settle: number; regrip: number
  /** Turn, in rad/s, that eases the nose past a wall it will brush within ahead seconds; nothing helps against driving straight into one. */
  guide: number; ahead: number
  /** Speed a hard turn costs above bend speed, as a part per s at full lock: whoever turns in too fast gets round instead of into the wall. Drifting is free of it. */
  bite: number; bend: number
  /** How fast sideways slip dies, on grip and while drifting. Lower slides longer. */
  grip: number; slide: number
  /** Drift turning: the pull of the drift itself and how much the stick can add or take away. */
  driftTurn: number; driftSteer: number
  /** Part of the gauge a second of drifting fills, at full speed and well sideways in a bend. Only a real change of direction counts, so weaving never pays; recall is how long, in s, the old direction is remembered. A full gauge becomes a booster; hold is how many can be kept. */
  fill: number; hold: number; recall: number
  /** How far round it must have come, as a sine, before the gauge fills at all, and how much more until it fills at full speed. */
  swing: [number, number]
  /** Part of the top speed lost while sliding without getting round anything. */
  scrub: number
  /** Seconds a booster burns. */
  boost: number
  /** The short burst for letting go of a drift: seconds after the least and after a long one, the parts of the gauge the drift must have filled for each, and its top speed. Tapping fills nothing and so gives nothing. */
  burst: [number, number]; burstFrom: [number, number]; burstTop: number
  /** Speed into a wall, in m/s, that puts a booster out. */
  snuff: number
  /** Part of the top speed lost per unit of climb; a booster does not feel it. */
  climb: number
  boostTop: number; boostAccel: number; hop: number
  /** Part of what a wall usually costs. */
  bounce: number
  /** Part of the gauge that fills in a second of merely driving. */
  trickle: number
  /** Parked cars are no obstacle. */
  ram: boolean
}
export const FEEL: Feel = {
  top: 26, accel: 17, brake: 32, coast: 7, reverse: 9, grass: 0.5, turnSlow: 2.4, turnFast: 1.1, pivot: 2.2, settle: 34, regrip: 0.35, guide: 3, ahead: 0.3, bite: 0.6, bend: 13, grip: 12, slide: 2.1, driftTurn: 1.2, driftSteer: 1.3,
  fill: 0.75, hold: 2, recall: 0.9, swing: [0.05, 0.2], scrub: 0.2, boost: 2, burst: [0.5, 0.7], burstFrom: [0.09, 0.3], burstTop: 1.2, climb: 1.2, snuff: 3, boostTop: 1.42, boostAccel: 45, hop: 3.4,
  bounce: 1, trickle: 0, ram: false,
}

/** steer is -15 (full left) to 15 (full right), so that a finger and a server agree on it exactly. */
export type Input = { steer: number
  /** 1 forward, 0 rolling, -1 braking and then backwards. */
  gas: number; drift: boolean
  /** Lights a booster, if there is one. */
  fire: boolean
  /** Puts the machine back on the road where it last was. */
  back: boolean }
export const IDLE: Input = { steer: 0, gas: 0, drift: false, fire: false, back: false }

export type Kart = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  /** Where the nose points; 0 looks along +x and a left turn is positive. */
  a: number
  /** -1 or 1 while drifting; the gauge, 0 to 1, how much of it this drift has filled, and boosters saved up. */
  drift: number; charge: number; slid: number; stock: number
  /** How fast the nose is coming round, and how much of the last drift is still in the wheels, 1 to 0: neither ever jumps. */
  yaw: number; loose: number
  /** This press of the button has not started a drift yet, so steering a moment later still does. */
  armed: boolean
  /** Seconds left of a booster and of the small push. lit: the button is still down from the last time. */
  boost: number; kick: number; lit: boolean; air: number
  /** The way it went a moment ago; stops passed; the last good spot on a road, and seconds left of being put back there. */
  wasX: number; wasZ: number; lap: number; safeX: number; safeZ: number; safeA: number; still: number
  /** What happened in the last step, for sound and pictures only. */
  hit: number; edge: boolean; off: boolean; land: number
  /** 1: small push, 2: a booster is ready, 3: one was lit. */
  spark: number
}

export const spawn = ({ start }: Track = SOLO): Kart => {
  const [x, z] = start.at, [cx, cz] = start.face
  return { x, y: heightAt(x, z), z, vx: 0, vy: 0, vz: 0, a: heading(cx, cz), drift: 0, charge: 0, slid: 0, wasX: cx, wasZ: cz, stock: 0, yaw: 0, loose: 0, armed: true, boost: 0, kick: 0, lit: false, air: 0, lap: 0, safeX: x, safeZ: z, safeA: heading(cx, cz), still: 0, hit: 0, edge: false, off: false, land: 0, spark: 0 }
}
/** Angle whose cos and sin point along a unit vector, found by halving so that it needs no atan2. */
const heading = (dx: number, dz: number) => {
  let lo = 0, hi = PI
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (cos(m) > dx) lo = m; else hi = m }
  return dz > 0 ? -lo : lo
}

export const speedOf = (k: Kart) => len(k.vx, k.vz)
/** 0 to 3, for sparks and sounds: how far the gauge has come. */
export const level = (charge: number) => (charge >= 0.99 ? 3 : charge > 0.6 ? 2 : charge > 0.2 ? 1 : 0)
/** Fills the gauge. With all places taken it waits full. */
export const fill = (f: Feel, k: Kart, by: number) => {
  k.charge = Math.min(1, k.charge + by)
  if (k.charge >= 1 && k.stock < f.hold) { k.stock++; k.charge = 0; k.spark = 2 }
}

/** Half the width of a machine, near enough to round for walls and poles. */
const BODY = 1
/** Seconds of standing still that being put back on the road costs. */
const PUT_BACK = 1

export const step = (f: Feel, k: Kart, input: Input, { stops, laid }: Track = SOLO) => {
  const dt = TICK, steer = clamp(input.steer, -15, 15) / 15
  k.hit = 0; k.land = 0; k.spark = 0; k.edge = false
  if (k.boost > 0) k.boost -= dt
  if (k.kick > 0) k.kick -= dt
  if (input.back && k.still <= 0) { k.x = k.safeX; k.z = k.safeZ; k.y = heightAt(k.x, k.z); k.a = k.safeA; k.vx = k.vy = k.vz = 0; k.air = k.boost = k.kick = 0; k.drift = 0; k.slid = 0; k.yaw = k.loose = 0; k.still = PUT_BACK }
  if (k.still > 0) { k.still -= dt; return }
  const cx = cos(k.a), cz = -sin(k.a)
  let fwd = k.vx * cx + k.vz * cz, side = k.vx * -cz + k.vz * cx
  const ground = k.air <= 0, on = paved(k.x, k.z)
  k.off = !on && ground

  // drift: starts with a small hop, bends towards the side it was started on, pays out on release
  if (!input.drift) k.armed = true
  if (input.drift && k.armed && ground && !k.drift && fwd > f.top * 0.4 && Math.abs(steer) > 0.2) { k.drift = steer > 0 ? 1 : -1; k.armed = false; k.slid = 0; k.vy = f.hop; k.air = 0.0001 }
  if (k.drift && (!input.drift || fwd < f.top * 0.3)) {
    if (!input.drift && k.slid >= f.burstFrom[0]) { k.kick = f.burst[0] + (f.burst[1] - f.burst[0]) * clamp((k.slid - f.burstFrom[0]) / (f.burstFrom[1] - f.burstFrom[0]), 0, 1); k.spark = 1 }
    k.drift = 0; k.slid = 0
  }
  if (input.fire && !k.lit && k.stock > 0 && k.boost <= 0.2) { k.stock--; k.boost = f.boost; fill(f, k, 0); k.spark = 3 }
  k.lit = input.fire
  if (f.trickle > 0 && ground && fwd > 5) fill(f, k, dt * f.trickle)

  // where it has been going of late: a real bend leaves that behind, weaving to and fro does not
  const v0 = len(k.vx, k.vz)
  if (v0 > 3) { const q = dt / f.recall; k.wasX += (k.vx / v0 - k.wasX) * q; k.wasZ += (k.vz / v0 - k.wasZ) * q }
  const bend = k.drift && v0 > 3 ? clamp((((k.wasX * k.vz - k.wasZ * k.vx) / v0) * k.drift - f.swing[0]) / f.swing[1], 0, 1) : k.drift ? 0 : 1
  let turn = 0
  if (k.drift) {
    turn = -k.drift * (f.driftTurn + f.driftSteer * steer * k.drift)
    // the longer, the further sideways and the faster, the more
    if (ground) { const by = dt * f.fill * bend * (0.4 + 0.6 * clamp(Math.abs(side) / (Math.abs(fwd) * 0.3 + 1), 0, 1)) * clamp(fwd / f.top, 0, 1); k.slid += by; fill(f, k, by) }
  } else turn = -steer * (f.turnSlow + (f.turnFast - f.turnSlow) * clamp(Math.abs(fwd) / f.top, 0, 1)) * clamp(fwd / f.pivot, -1, 1)
  // faster than the engine alone can go, a machine runs wide: a booster is for straights
  if (fwd > f.top) { const over = f.top / fwd; turn *= over * over * over }
  if (f.guide > 0 && ground && fwd > 7) touch(k.x + k.vx * f.ahead, k.z + k.vz * f.ahead, BODY + 0.6, (nx, nz, deep, open) => {
    const into = -(k.vx * nx + k.vz * nz) / v0
    if (!open && into > 0 && into < 0.65) turn -= (cx * nz - cz * nx > 0 ? 1 : -1) * f.guide * Math.min(1, deep)
  }, f.ram, laid)
  k.yaw += (turn - k.yaw) * Math.min(1, dt * f.settle)
  k.a = wrap(k.a + k.yaw * dt * (ground ? 1 : 0.55))
  k.loose = k.drift ? 1 : Math.max(0, k.loose - dt / f.regrip)

  const boosting = k.boost > 0 && input.gas >= 0, pushed = k.kick > 0 && input.gas >= 0 && !boosting, rise = (heightAt(k.x + cx * 3, k.z + cz * 3) - heightAt(k.x, k.z)) / 3
  const top = (boosting ? f.top * f.boostTop : pushed ? f.top * f.burstTop : f.top * (1 - f.climb * clamp(rise, 0, 0.15))) * (k.off ? f.grass : 1) * (1 - f.scrub * (1 - bend))
  if (ground || boosting) {
    if (input.gas < 0) fwd = fwd > 0.5 ? fwd - f.brake * dt : Math.max(-f.reverse * (k.off ? f.grass : 1), fwd - f.accel * 0.7 * dt)
    else if (input.gas > 0 || boosting) { if (fwd < top) fwd = Math.min(top, fwd + (boosting ? f.boostAccel : pushed ? f.boostAccel * 0.8 : f.accel * (1 - clamp(fwd / f.top, 0, 1) * 0.55)) * dt) }
    else fwd -= clamp(fwd, -f.coast * dt, f.coast * dt)
    if (!k.drift && !boosting && fwd > f.bend) fwd -= (fwd - f.bend) * steer * steer * f.bite * dt
    if (fwd > top) fwd += (top - fwd) * Math.min(1, dt * (k.off ? 5 : 1.6))
  }
  if (ground) side -= side * Math.min(1, dt * (f.grip + (f.slide - f.grip) * k.loose))

  // the nose has turned, the momentum has not: that difference is the slide
  k.vx = fwd * cx + side * -cz; k.vz = fwd * cz + side * cx
  k.x += k.vx * dt; k.z += k.vz * dt

  for (let round = 0; round < 3; round++) touch(k.x, k.z, BODY, (nx, nz, deep, open) => {
    k.x += nx * deep; k.z += nz * deep
    const into = -(k.vx * nx + k.vz * nz)
    if (into <= 0) return
    // the nose is helped round to where there is room
    const back = cos(k.a) * nx - sin(k.a) * nz, cross = cos(k.a) * nz + sin(k.a) * nx
    if (open) { k.edge = true; k.vx += nx * into; k.vz += nz * into; if (back < 0.5) k.a = wrap(k.a - (cross > 0 ? 1 : -1) * 4 * dt); return }
    const v = len(k.vx, k.vz)
    k.vx += nx * into * 1.15; k.vz += nz * into * 1.15
    // a glancing touch costs little, a head-on one more
    const keep = 1 - clamp((into / (v + 0.01)) * 0.3, 0, 0.3) * f.bounce
    k.vx *= keep; k.vz *= keep
    if (into > k.hit) k.hit = into
    if (f.bounce < 1) {
      // off along the wall, to the side the nose is turned to, with nearly all the speed it came with
      const s = cross > 0 ? 1 : -1, go = v * (1 - 0.5 * f.bounce)
      if (len(k.vx, k.vz) < go) { k.vx = nz * s * go; k.vz = -nx * s * go }
      if (back < 0) k.a = wrap(k.a - s * 0.15)
      return
    }
    if (back < 0 && into < v * 0.8) k.a = wrap(k.a - (cross > 0 ? 1 : -1) * 0.05)
    if (into > f.snuff) k.boost = 0
    if (into > 9) { k.drift = 0; k.slid = 0 }
  }, f.ram, laid)
  if (ground && fwd > 6 && paved(k.x, k.z) && room(k.x, k.z, 3.2, false, laid) >= 3.2) { k.safeX = k.x; k.safeZ = k.z; k.safeA = k.a }

  const s = stops[k.lap]
  if (s && (k.x - s.at[0]) * (k.x - s.at[0]) + (k.z - s.at[1]) * (k.z - s.at[1]) < s.r * s.r) k.lap++

  const h = heightAt(k.x, k.z)
  if (ground) {
    const lift = (h - k.y) / dt
    // springs hold a machine down over any crest; only a sudden drop lets it fly
    if (lift < -LET_GO && speedOf(k) > 10) { k.air = 0.0001; k.vy = clamp(k.vy, -3, 9); k.y += k.vy * dt }
    else { k.vy = clamp(k.vy + (lift - k.vy) * 0.35, -14, 14); k.y = h }
  }
  if (k.air > 0) {
    k.air += dt
    k.vy -= G * dt
    k.y += k.vy * dt
    if (k.y <= h) { k.land = -k.vy; k.y = h; k.air = 0; k.vy = 0 }
  }
}
