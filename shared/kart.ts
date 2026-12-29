import type { Slice, Track } from './tracks'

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
  /** Seconds of drift that fill boost levels one, two and three, and what each gives. */
  charge: [number, number, number]; boost: [number, number, number]
  /** How much of that charging is left where the road does not bend the way of the drift, so that weaving down a straight never pays. */
  straight: number
  boostTop: number; boostAccel: number; hop: number
  /** Boost for pressing drift in the air and landing it. */
  trick: number
  /** How firmly the nose drifts back along the road when the stick is let go, in rad/s: a hand for beginners that a good line never feels. */
  guide: number
}
export const FEEL: Feel = {
  top: 26, accel: 17, grass: 0.58, turnSlow: 2.6, turnFast: 1.6, grip: 12, slide: 2.1, driftTurn: 1.35, driftSteer: 1.15,
  charge: [0.275, 0.575, 0.95], boost: [0.5, 1.15, 2.0], straight: 0.15, boostTop: 1.38, boostAccel: 60, hop: 3.4, trick: 0.8, guide: 0.9,
}

/** steer is -15 (full left) to 15 (full right), so that a finger and a server agree on it exactly. */
export type Input = { steer: number; drift: boolean; brake: boolean; use: boolean }
export const IDLE: Input = { steer: 0, drift: false, brake: false, use: false }

export type Kart = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  /** Where the nose points; 0 looks along +x and a left turn is positive. */
  a: number
  /** -1 or 1 while drifting, and for how long it has been charging. */
  drift: number; charge: number; held: boolean
  /** This press of the button has not started a drift yet, so steering a moment later still does. */
  armed: boolean
  boost: number; air: number; stun: number; trick: boolean
  /** Nearest slice of the track, laps done, and metres gone since the start line. */
  at: number; lap: number; gone: number
  /** What happened in the last step, for sound and pictures only. */
  hit: number; off: boolean; land: number; spark: number
}

export const spawn = (t: Track, slot: number): Kart => {
  const n = t.line.length, i = (n - 3 - Math.floor(slot / 2) * 3 + n) % n, s = t.line[i], o = slot % 2 ? 2.6 : -2.6, x = s.x - s.dz * o, z = s.z + s.dx * o
  return { x, y: s.y, z, vx: 0, vy: 0, vz: 0, a: heading(s), drift: 0, charge: 0, held: false, armed: true, boost: 0, air: 0, stun: 0, trick: false, at: i, lap: -1, gone: (i - n) * (t.length / n), hit: 0, off: false, land: 0, spark: 0 }
}
/** Angle whose cos and sin point along the slice, found by halving so that it needs no atan2. */
const heading = (s: Slice) => {
  let lo = 0, hi = PI
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (cos(m) > s.dx) lo = m; else hi = m }
  return s.dz > 0 ? -lo : lo
}

/** Height of the road bed under a kart, with any jump ramp built on it. */
export const floor = (t: Track, at: number, x: number, z: number) => {
  const n = t.line.length, c = t.line[at], u = ((x - c.x) * c.dx + (z - c.z) * c.dz) / (t.length / n), e = t.line[(at + (u < 0 ? n - 1 : 1)) % n], v = Math.min(1, u < 0 ? -u : u)
  let h = c.y + (e.y - c.y) * v
  for (const r of t.ramps) {
    const s = t.line[r.at], along = (x - s.x) * s.dx + (z - s.z) * s.dz, side = (x - s.x) * -s.dz + (z - s.z) * s.dx
    if (Math.abs(at - r.at) < 12 && along >= 0 && along <= r.long && Math.abs(side) < s.w) h += (along / r.long) * r.high
  }
  return h
}

/** Finds the slice a kart is on and how far it has come. */
export const follow = (t: Track, k: Kart) => {
  const n = t.line.length
  let best = k.at, d = Infinity
  for (let j = -3; j <= 5; j++) {
    const i = (k.at + j + n) % n, s = t.line[i], e = (s.x - k.x) * (s.x - k.x) + (s.z - k.z) * (s.z - k.z)
    if (e < d) { d = e; best = i }
  }
  if (best < n / 4 && k.at > (n * 3) / 4) k.lap++
  if (best > (n * 3) / 4 && k.at < n / 4) k.lap--
  k.at = best
  const s = t.line[best]
  k.gone = k.lap * t.length + best * (t.length / n) + (k.x - s.x) * s.dx + (k.z - s.z) * s.dz
  return s
}

export const speedOf = (k: Kart) => len(k.vx, k.vz)
export const level = (f: Feel, charge: number) => (charge >= f.charge[2] ? 3 : charge >= f.charge[1] ? 2 : charge >= f.charge[0] ? 1 : 0)

/** 1 where the road curves the way the kart is drifting, from a radius of about 100 m down; least on a straight or against the bend. */
const bent = (t: Track, k: Kart, least: number) => {
  const n = t.line.length
  let b = 0
  for (let j = -2; j <= 4; j++) b += t.line[(k.at + j + n) % n].bend
  return clamp((-b * k.drift) / 7 / 0.01, least, 1)
}

export const step = (t: Track, f: Feel, k: Kart, input: Input) => {
  const dt = TICK, steer = clamp(input.steer, -15, 15) / 15
  k.hit = 0; k.land = 0; k.spark = 0
  if (k.stun > 0) k.stun -= dt
  if (k.boost > 0) k.boost -= dt
  const cx = cos(k.a), cz = -sin(k.a)
  let fwd = k.vx * cx + k.vz * cz, side = k.vx * -cz + k.vz * cx
  const ground = k.air <= 0, stunned = k.stun > 0

  // drift: starts with a small hop, bends towards the side it was started on, pays out on release
  const press = input.drift && !k.held
  k.held = input.drift
  if (!input.drift) k.armed = true
  if (press && k.air > 0.12 && f.trick && !stunned) k.trick = true
  if (input.drift && k.armed && ground && !stunned && !k.drift && fwd > f.top * 0.4 && Math.abs(steer) > 0.2) { k.drift = steer > 0 ? 1 : -1; k.armed = false; k.charge = 0; k.vy = f.hop; k.air = 0.0001 }
  if (k.drift && (!input.drift || stunned || fwd < f.top * 0.3)) {
    const l = stunned || fwd < f.top * 0.3 ? 0 : level(f, k.charge)
    if (l) { k.boost = Math.max(k.boost, f.boost[l - 1]); k.spark = l }
    k.drift = 0; k.charge = 0
  }

  let turn = 0
  if (k.drift) {
    const into = steer * k.drift
    turn = -k.drift * (f.driftTurn + f.driftSteer * into)
    if (ground) k.charge += dt * (into > 0.3 ? 1.25 : into < -0.3 ? 0.7 : 1) * bent(t, k, f.straight)
  } else turn = -steer * (f.turnSlow + (f.turnFast - f.turnSlow) * clamp(fwd / f.top, 0, 1)) * clamp(fwd / 5, 0, 1)
  if (stunned) turn *= 0.2
  if (!k.drift && ground && f.guide) {
    const r = t.line[(k.at + 3) % t.line.length], cross = cos(k.a) * r.dz + sin(k.a) * r.dx, loose = 1 - Math.abs(steer)
    turn -= clamp(cross * 3, -1, 1) * f.guide * loose * clamp(fwd / 10, 0, 1)
  }
  k.a = wrap(k.a + turn * dt * (ground ? 1 : 0.55))

  const boosting = k.boost > 0 && !stunned
  const top = (boosting ? f.top * f.boostTop : f.top) * (k.off && !boosting ? f.grass : 1)
  if (ground || boosting) {
    const push = stunned ? 0 : input.brake ? -28 : boosting ? f.boostAccel : f.accel * (1 - clamp(fwd / f.top, 0, 1) * 0.55)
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
      if (into > 9) { k.drift = 0; k.charge = 0 }
    }
  }

  const h = floor(t, k.at, k.x, k.z)
  if (ground) {
    const rise = (h - k.y) / dt
    // springs hold a kart down over any crest of the road; only the sudden end of a ramp lets it fly
    if (rise < -LET_GO && speedOf(k) > 10) { k.air = 0.0001; k.vy = clamp(k.vy, -3, 9); k.y += k.vy * dt }
    else { k.vy = clamp(k.vy + (rise - k.vy) * 0.35, -14, 14); k.y = h }
  }
  if (k.air > 0) {
    k.air += dt
    k.vy -= G * dt
    k.y += k.vy * dt
    if (k.y <= h) { k.land = -k.vy; k.y = h; k.air = 0; k.vy = 0; if (k.trick) { k.trick = false; k.boost = Math.max(k.boost, f.trick); k.spark = 1 } }
  }
}
