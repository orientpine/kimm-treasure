import { on, STEP, type Slice, type Track } from './tracks'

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
  top: number; accel: number; grass: number
  /** Turning at full lock: standing-start and full-speed values. */
  turnSlow: number; turnFast: number
  /** How fast sideways slip dies, on grip and while drifting. Lower slides longer. */
  grip: number; slide: number
  /** Drift turning: the pull of the drift itself and how much the stick can add or take away. */
  driftTurn: number; driftSteer: number
  /** Part of the gauge a second of drifting fills, at full speed and well sideways in a bend. Only bends count, so weaving down a straight never pays. A full gauge becomes a booster; hold is how many can be kept. */
  fill: number; hold: number
  /** Part of the top speed lost while sliding where the road does not bend that way. */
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
  /** Gauge for pressing drift in the air and landing it. */
  trick: number
  /** How firmly the nose drifts back along the road when the stick is let go, in rad/s: a hand for beginners that a good line never feels. */
  guide: number
}
export const FEEL: Feel = {
  top: 26, accel: 17, grass: 0.58, turnSlow: 2.6, turnFast: 1.6, grip: 12, slide: 2.1, driftTurn: 1.35, driftSteer: 1.15,
  fill: 0.25, hold: 2, scrub: 0.2, boost: 2, burst: [0.5, 0.7], burstFrom: [0.09, 0.3], burstTop: 1.2, climb: 1.2, snuff: 3, boostTop: 1.42, boostAccel: 45, hop: 3.4, trick: 0.15, guide: 0.9,
}

/** steer is -15 (full left) to 15 (full right), so that a finger and a server agree on it exactly. */
export type Input = { steer: number; drift: boolean; brake: boolean; use: boolean
  /** Lights a booster, if there is one. */
  fire: boolean }
export const IDLE: Input = { steer: 0, drift: false, brake: false, use: false, fire: false }

export type Kart = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  /** Where the nose points; 0 looks along +x and a left turn is positive. */
  a: number
  /** -1 or 1 while drifting; the gauge, 0 to 1, how much of it this drift has filled, and boosters saved up. */
  drift: number; charge: number; slid: number; stock: number; held: boolean
  /** This press of the button has not started a drift yet, so steering a moment later still does. */
  armed: boolean
  /** Seconds left of a booster and of the small push. lit: the button is still down from the last time. */
  boost: number; kick: number; lit: boolean; air: number; stun: number; trick: boolean
  /** Nearest slice of the track, stops passed, ticks spent pressed against something, and metres gone since the start. */
  at: number; lap: number; jam: number; gone: number
  /** What happened in the last step, for sound and pictures only. */
  hit: number; off: boolean; land: number
  /** 1: small push, 2: a booster is ready, 3: one was lit. */
  spark: number
}

export const spawn = (t: Track, slot: number): Kart => {
  const i = 9 - Math.floor(slot / 2) * 2, s = t.line[i], off = (slot % 2 ? 1 : -1) * s.w * 0.42, x = s.x - s.dz * off, z = s.z + s.dx * off
  return { x, y: s.y, z, vx: 0, vy: 0, vz: 0, a: heading(s), drift: 0, charge: 0, slid: 0, stock: 0, held: false, armed: true, boost: 0, kick: 0, lit: false, air: 0, stun: 0, trick: false, at: i, lap: 0, jam: 0, gone: i * t.ways[0].step, hit: 0, off: false, land: 0, spark: 0 }
}
/** Angle whose cos and sin point along the slice, found by halving so that it needs no atan2. */
const heading = (s: Slice) => {
  let lo = 0, hi = PI
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (cos(m) > s.dx) lo = m; else hi = m }
  return s.dz > 0 ? -lo : lo
}

/** Height of the road bed under a kart, with any jump ramp built on it. */
export const floor = (t: Track, at: number, x: number, z: number) => {
  const c = t.line[at], u = ((x - c.x) * c.dx + (z - c.z) * c.dz) / t.ways[t.owner[at]].step, e = t.line[on(t, at, u < 0 ? -1 : 1)], v = Math.min(1, u < 0 ? -u : u)
  let h = c.y + (e.y - c.y) * v
  for (const r of t.ramps) {
    const s = t.line[r.at], along = (x - s.x) * s.dx + (z - s.z) * s.dz, side = (x - s.x) * -s.dz + (z - s.z) * s.dx
    if (t.owner[at] === t.owner[r.at] && Math.abs(at - r.at) < 12 && along >= 0 && along <= r.long && Math.abs(side) < s.w) h += (along / r.long) * r.high
  }
  return h
}

/** Finds the slice a kart is on, on whichever way it has taken, and how far it has come. */
export const follow = (t: Track, k: Kart) => {
  let best = k.at, d = Infinity
  const look = (i: number) => { const s = t.line[i], e = (s.x - k.x) * (s.x - k.x) + (s.z - k.z) * (s.z - k.z); if (e < d) { d = e; best = i } }
  for (let j = -3; j <= 8; j++) look(on(t, k.at, j))
  for (const o of t.twins[k.at]) for (let j = -2; j <= 3; j++) if (t.owner[o + j] === t.owner[o]) look(o + j)
  k.at = best
  const s = t.line[best], w = t.ways[t.owner[best]], leg = t.legs[w.leg], n = w.to - w.from + 1
  k.lap = w.leg
  k.gone = leg.start + ((best - w.from + ((k.x - s.x) * s.dx + (k.z - s.z) * s.dz) / w.step) / n) * leg.length
  return s
}

export const speedOf = (k: Kart) => len(k.vx, k.vz)
/** 0 to 3, for sparks and sounds: how far the gauge has come. */
export const level = (charge: number) => (charge >= 0.99 ? 3 : charge > 0.6 ? 2 : charge > 0.2 ? 1 : 0)
/** Fills the gauge. With all places taken it waits full. */
export const fill = (f: Feel, k: Kart, by: number) => {
  k.charge = Math.min(1, k.charge + by)
  if (k.charge >= 1 && k.stock < f.hold) { k.stock++; k.charge = 0; k.spark = 2 }
}

/** 1 where the road curves the way the kart is drifting, from a radius of about 100 m down; 0 on a straight or against the bend. */
const bent = (t: Track, k: Kart) => {
  let b = 0
  for (let j = -2; j <= 4; j++) b += t.line[on(t, k.at, j)].bend
  return clamp((-b * k.drift) / 7 / 0.01, 0, 1)
}

export const step = (t: Track, f: Feel, k: Kart, input: Input) => {
  const dt = TICK, steer = clamp(input.steer, -15, 15) / 15
  k.hit = 0; k.land = 0; k.spark = 0
  if (k.stun > 0) k.stun -= dt
  if (k.boost > 0) k.boost -= dt
  if (k.kick > 0) k.kick -= dt
  const cx = cos(k.a), cz = -sin(k.a)
  let fwd = k.vx * cx + k.vz * cz, side = k.vx * -cz + k.vz * cx
  const ground = k.air <= 0, stunned = k.stun > 0

  // drift: starts with a small hop, bends towards the side it was started on, pays out on release
  const press = input.drift && !k.held
  k.held = input.drift
  if (!input.drift) k.armed = true
  if (press && k.air > 0.12 && f.trick && !stunned) k.trick = true
  if (input.drift && k.armed && ground && !stunned && !k.drift && fwd > f.top * 0.4 && Math.abs(steer) > 0.2) { k.drift = steer > 0 ? 1 : -1; k.armed = false; k.slid = 0; k.vy = f.hop; k.air = 0.0001 }
  if (k.drift && (!input.drift || stunned || fwd < f.top * 0.3)) {
    if (!input.drift && !stunned && k.slid >= f.burstFrom[0]) { k.kick = f.burst[0] + (f.burst[1] - f.burst[0]) * clamp((k.slid - f.burstFrom[0]) / (f.burstFrom[1] - f.burstFrom[0]), 0, 1); k.spark = 1 }
    k.drift = 0; k.slid = 0
  }
  if (input.fire && !k.lit && k.stock > 0 && k.boost <= 0.2 && !stunned) { k.stock--; k.boost = f.boost; fill(f, k, 0); k.spark = 3 }
  k.lit = input.fire

  let turn = 0
  const bend = k.drift ? bent(t, k) : 1
  if (k.drift) {
    const into = steer * k.drift
    turn = -k.drift * (f.driftTurn + f.driftSteer * into)
    // the longer, the further sideways and the faster, the more
    if (ground) { const by = dt * f.fill * bend * (0.4 + 0.6 * clamp(Math.abs(side) / (Math.abs(fwd) * 0.3 + 1), 0, 1)) * clamp(fwd / f.top, 0, 1); k.slid += by; fill(f, k, by) }
  } else turn = -steer * (f.turnSlow + (f.turnFast - f.turnSlow) * clamp(fwd / f.top, 0, 1)) * clamp(fwd / 5, 0, 1)
  // faster than the engine alone can go, a machine runs wide: a booster is for straights
  if (fwd > f.top) { const over = f.top / fwd; turn *= over * over * over }
  if (stunned) turn *= 0.2
  if (!k.drift && ground && f.guide) {
    const r = t.line[on(t, k.at, 3)], cross = cos(k.a) * r.dz + sin(k.a) * r.dx, loose = 1 - Math.abs(steer)
    turn -= clamp(cross * 3, -1, 1) * f.guide * loose * clamp(fwd / 10, 0, 1)
  }
  k.a = wrap(k.a + turn * dt * (ground ? 1 : 0.55))

  const boosting = k.boost > 0 && !stunned, pushed = k.kick > 0 && !stunned && !boosting, rise = (t.line[on(t, k.at, 2)].y - t.line[k.at].y) / (STEP * 2)
  const top = (boosting ? f.top * f.boostTop : pushed ? f.top * f.burstTop : f.top * (1 - f.climb * clamp(rise, 0, 0.15))) * (k.off ? f.grass : 1) * (1 - f.scrub * (1 - bend))
  if (ground || boosting) {
    const push = stunned ? 0 : input.brake ? -28 : boosting ? f.boostAccel : pushed ? f.boostAccel * 0.8 : f.accel * (1 - clamp(fwd / f.top, 0, 1) * 0.55)
    if (push < 0) fwd = Math.max(fwd > 0 ? 0 : fwd, fwd + push * dt)
    else if (fwd < top) fwd = Math.min(top, fwd + push * dt)
    if (fwd > top) fwd += (top - fwd) * Math.min(1, dt * (k.off ? 5 : 1.6))
    if (stunned) fwd -= fwd * Math.min(1, dt * 3.2)
  }
  if (ground) side -= side * Math.min(1, dt * (k.drift ? f.slide : f.grip))

  // the nose has turned, the momentum has not: that difference is the slide
  k.vx = fwd * cx + side * -cz; k.vz = fwd * cz + side * cx
  k.x += k.vx * dt; k.z += k.vz * dt

  const s = follow(t, k), out = (k.x - s.x) * -s.dz + (k.z - s.z) * s.dx, far = Math.abs(out)
  k.off = far > s.w && ground
  if (far > s.edge) {
    const way = out > 0 ? 1 : -1, nx = -s.dz * way, nz = s.dx * way, into = k.vx * nx + k.vz * nz
    k.x -= nx * (far - s.edge); k.z -= nz * (far - s.edge)
    if (into > 0) {
      const v = len(k.vx, k.vz)
      k.vx -= nx * into * 1.35; k.vz -= nz * into * 1.35
      // a glancing touch costs little, a head-on one a lot; either way the nose is helped back along the road
      const keep = 1 - clamp((into / (v + 0.01)) * 0.5, 0, 0.5)
      k.vx *= keep; k.vz *= keep
      k.hit = into
      const cross = cos(k.a) * s.dz + sin(k.a) * s.dx
      k.a = wrap(k.a - clamp(cross, -1, 1) * 0.09)
      // a booster does not survive a real knock
      if (into > f.snuff) k.boost = 0
      if (into > 9) { k.drift = 0; k.slid = 0 }
    }
  }

  // pressed against something for most of a second: back to the middle of the road, facing the right way
  k.jam = speedOf(k) < 2.5 && ground && !stunned && !input.brake ? k.jam + 1 : 0
  if (k.jam > 45) { const c = t.line[k.at]; k.x = c.x; k.z = c.z; k.y = c.y; k.a = heading(c); k.vx = c.dx * 8; k.vz = c.dz * 8; k.jam = 0; k.drift = 0; follow(t, k) }

  const h = floor(t, k.at, k.x, k.z)
  if (ground) {
    const lift = (h - k.y) / dt
    // springs hold a kart down over any crest of the road; only the sudden end of a ramp lets it fly
    if (lift < -LET_GO && speedOf(k) > 10) { k.air = 0.0001; k.vy = clamp(k.vy, -3, 9); k.y += k.vy * dt }
    else { k.vy = clamp(k.vy + (lift - k.vy) * 0.35, -14, 14); k.y = h }
  }
  if (k.air > 0) {
    k.air += dt
    k.vy -= G * dt
    k.y += k.vy * dt
    if (k.y <= h) { k.land = -k.vy; k.y = h; k.air = 0; k.vy = 0; if (k.trick) { k.trick = false; fill(f, k, f.trick) } }
  }
}
