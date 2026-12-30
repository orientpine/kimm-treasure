import * as THREE from 'three'
import { Mesher, type RGB, type V3 } from '../mesher'

const DARK: RGB = [0.05, 0.05, 0.055], STEEL: RGB = [0.5, 0.52, 0.55], TYRE: RGB = [0.035, 0.035, 0.04], LAMP: RGB = [1.6, 1.5, 1.2], REAR: RGB = [0.9, 0.04, 0.03]
const mix = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]
const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12, clearcoat: 0.7, clearcoatRoughness: 0.25 })
const rubber = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })

export const NAMES = ['굴착기', '트랙터', '지게차', '네 발 로봇'] as const
export const COLOURS: RGB[] = [[1, 0.6, 0.02], [0.86, 0.09, 0.06], [0.06, 0.32, 0.86], [0.07, 0.6, 0.27], [0.95, 0.95, 0.93], [0.62, 0.16, 0.78], [0.02, 0.66, 0.72], [1, 0.36, 0.56]]

/** What a machine is doing this frame. go: metres covered since the last one; lift: up in the air; jab: 0 to 1 right after a launch. */
export type Pose = { go: number; pace: number; steer: number; drift: number; air: boolean; boost: boolean; squash: number; time: number; dt: number }
/** A machine to drive: nose along +x, about 2 m long, standing on y = 0. body tilts, the rest stays level. */
export type Machine = { root: THREE.Group; body: THREE.Group; pose: (p: Pose) => void }

const mesh = (m: Mesher, mat: THREE.Material = paint, shadow = true) => { const o = new THREE.Mesh(m.geometry(), mat); o.castShadow = shadow; o.receiveShadow = true; return o }
const rod = (m: Mesher, a: V3, b: V3, w: number, c: RGB) => {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = d.clone().normalize(), u = new THREE.Vector3(0, 0, 1).cross(n); if (u.lengthSq() < 1e-4) u.set(0, 1, 0); u.normalize()
  const v = n.clone().cross(u), P = (e: V3, i: number, j: number): V3 => [e[0] + (u.x * i + v.x * j) * w, e[1] + (u.y * i + v.y * j) * w, e[2] + (u.z * i + v.z * j) * w]
  for (const [i, j, k, l, q] of [[1, 1, 1, -1, u], [-1, 1, -1, -1, u.clone().negate()], [1, 1, -1, 1, v], [1, -1, -1, -1, v.clone().negate()]] as [number, number, number, number, THREE.Vector3][]) m.quad([P(a, i / 2, j / 2), P(a, k / 2, l / 2), P(b, k / 2, l / 2), P(b, i / 2, j / 2)], [q.x, q.y, q.z], [[0, 0], [1, 0], [1, 1], [0, 1]], c)
}
/** Three corners as a quad with two in one place. */
const tri = (m: Mesher, a: V3, b: V3, c: V3, n: V3, col: RGB) => m.quad([a, b, c, c], n, [[0, 0], [1, 0], [1, 1], [1, 1]], col)
const UV: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
/** A box standing on y with its edges taken off, so that they catch the light. */
const slab = (m: Mesher, x: number, y: number, z: number, w: number, h: number, d: number, c: RGB, r = 0.045) => {
  const half = [w / 2, h / 2, d / 2], mid = [x, y + h / 2, z], cut = Math.min(r, ...half.map(v => v * 0.9)), unit = (v: number[]): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l] }
  // full says on which axes a corner reaches all the way out
  const at = (s: number[], full: number[]): V3 => [0, 1, 2].map(i => mid[i] + s[i] * (half[i] - (full.includes(i) ? 0 : cut))) as V3
  for (const i of [0, 1, 2]) {
    const [j, k] = [0, 1, 2].filter(q => q !== i)
    for (const p of [-1, 1]) {
      const s = (a: number, b: number) => { const v = [0, 0, 0]; v[i] = p; v[j] = a; v[k] = b; return v }, n: V3 = [0, 0, 0]; n[i] = p
      m.quad([at(s(-1, -1), [i]), at(s(1, -1), [i]), at(s(1, 1), [i]), at(s(-1, 1), [i])], n, UV, c)
      if (j > i) for (const q of [-1, 1]) m.quad([at(s(q, -1), [i]), at(s(q, 1), [i]), at(s(q, 1), [j]), at(s(q, -1), [j])], unit([0, 1, 2].map(a => (a === i ? p : a === j ? q : 0))), UV, c)
      if (k > i) for (const q of [-1, 1]) m.quad([at(s(-1, q), [i]), at(s(1, q), [i]), at(s(1, q), [k]), at(s(-1, q), [k])], unit([0, 1, 2].map(a => (a === i ? p : a === k ? q : 0))), UV, c)
    }
  }
  for (const p of [-1, 1]) for (const q of [-1, 1]) for (const s of [-1, 1]) tri(m, at([p, q, s], [0]), at([p, q, s], [1]), at([p, q, s], [2]), unit([p, q, s]), c)
}
/** A side view cut out and given a width across z, with softened rims. */
const hull = (m: Mesher, side: [number, number][], z: number, width: number, c: RGB, r = 0.04) => {
  const n = side.length, turn = side.reduce((a, p, i) => { const q = side[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1] }, 0) > 0 ? 1 : -1
  const out = side.map((p, i) => { const q = side[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [((q[1] - p[1]) / l) * turn, (-(q[0] - p[0]) / l) * turn] })
  const inner = side.map((p, i): [number, number] => { const a = out[(i + n - 1) % n], b = out[i], k = Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - ((a[0] + b[0]) / k) * r, p[1] - ((a[1] + b[1]) / k) * r] })
  const w = width / 2, flat = inner.map(p => new THREE.Vector2(p[0], p[1]))
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = side[i], b = side[j], [ox, oy] = out[i]
    m.quad([[a[0], a[1], z - w + r], [b[0], b[1], z - w + r], [b[0], b[1], z + w - r], [a[0], a[1], z + w - r]], [ox, oy, 0], UV, c)
    for (const s of [-1, 1]) m.quad([[a[0], a[1], z + s * (w - r)], [b[0], b[1], z + s * (w - r)], [inner[j][0], inner[j][1], z + s * w], [inner[i][0], inner[i][1], z + s * w]], [ox * 0.707, oy * 0.707, s * 0.707], UV, c)
  }
  for (const f of THREE.ShapeUtils.triangulateShape(flat, [])) for (const s of [-1, 1]) { const [a, b, d] = f.map((i): V3 => [inner[i][0], inner[i][1], z + s * w]); tri(m, a, b, d, [0, 0, s], c) }
}
const ring = (x: number, y: number, r: number, n = 12): [number, number][] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r])
/** A round lamp or dial looking along x. */
const dial = (m: Mesher, x: number, y: number, z: number, r: number, way: number, c: RGB) => {
  for (let i = 0; i < 12; i++) { const P = (k: number): V3 => [x, y + Math.sin((k / 12) * Math.PI * 2) * r, z + Math.cos((k / 12) * Math.PI * 2) * r]; tri(m, [x + way * r * 0.25, y, z], P(i), P(i + 1), [way, 0, 0], c) }
}
const wheels = new Map<string, THREE.BufferGeometry>()
const wheel = (r: number, w: number, hub: RGB, lugs = 0.05) => {
  const key = [r, w, lugs, ...hub].join()
  let g = wheels.get(key)
  if (!g) {
    const m = new Mesher(), n = 24, P = (a: number, q: number, z: number): V3 => [Math.cos(a) * q, Math.sin(a) * q, z]
    // from the tread over a round shoulder and the side wall to a dished rim
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, c = (a + b) / 2, X = Math.cos(c), Y = Math.sin(c), k = r * (1 - lugs * (i % 2)), tread: RGB = i % 2 ? TYRE : [0.075, 0.075, 0.085]
      m.quad([P(a, k, -w * 0.36), P(b, k, -w * 0.36), P(b, k, w * 0.36), P(a, k, w * 0.36)], [X, Y, 0], UV, tread)
      if (i % 2) for (const e of [a, b]) m.quad([P(e, r, -w * 0.36), P(e, k, -w * 0.36), P(e, k, w * 0.36), P(e, r, w * 0.36)], e === a ? [-Y, X, 0] : [Y, -X, 0], UV, TYRE)
      for (const s of [-1, 1]) {
        const band = (r0: number, z0: number, r1: number, z1: number, nr: number, nz: number, col: RGB) => m.quad([P(a, r0, s * z0), P(b, r0, s * z0), P(b, r1, s * z1), P(a, r1, s * z1)], [X * nr, Y * nr, s * nz], UV, col)
        band(k, w * 0.36, r * 0.86, w * 0.5, 0.6, 0.8, tread); band(r * 0.86, w * 0.5, r * 0.62, w * 0.46, -0.1, 0.99, TYRE); band(r * 0.62, w * 0.46, r * 0.55, w * 0.5, -0.3, 0.95, mix(hub, 1.1)); band(r * 0.55, w * 0.5, r * 0.44, w * 0.3, -0.85, 0.5, mix(hub, 0.7)); band(r * 0.44, w * 0.3, r * 0.2, w * 0.4, 0.4, 0.92, hub); band(r * 0.2, w * 0.4, 0.004, w * 0.46, 0.2, 0.98, mix(hub, 0.45))
      }
    }
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const a = (i / 6) * Math.PI * 2; m.box(Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32 - r * 0.035, s * w * 0.36, r * 0.07, r * 0.07, w * 0.1, 0, mix(hub, 0.3)) }
    wheels.set(key, g = m.geometry())
  }
  const o = new THREE.Mesh(g, rubber), pivot = new THREE.Group()
  o.castShadow = true; pivot.add(o)
  return { pivot, o, r }
}
/** A crawler belt. The same belt is kept with its plates in four places; showing them in turn makes it run. */
const BELTS = 4
let belts: THREE.BufferGeometry[] | null = null
const crawler = () => {
  const half = 0.6, r = 0.29, w = 0.34, y = 0.3, long = 4 * half + 2 * Math.PI * r, plates = 22
  const on = (d: number): [number, number, number, number] => {
    let q = ((d % long) + long) % long
    if (q < 2 * half) return [half - q, y - r, 0, -1]
    q -= 2 * half; if (q < Math.PI * r) { const a = -Math.PI / 2 - q / r; return [-half + Math.cos(a) * r, y + Math.sin(a) * r, Math.cos(a), Math.sin(a)] }
    q -= Math.PI * r; if (q < 2 * half) return [-half + q, y + r, 0, 1]
    q -= 2 * half; const a = Math.PI / 2 - q / r; return [half + Math.cos(a) * r, y + Math.sin(a) * r, Math.cos(a), Math.sin(a)]
  }
  belts ??= Array.from({ length: BELTS }, (_, f) => {
    const m = new Mesher()
    for (let i = 0; i < plates; i++) {
      const from = (i + f / BELTS) * (long / plates), a = on(from), b = on(from + (long / plates) * 0.74), c = on(from + long / plates)
      const band = (p: number[], q: number[], h: number, col: RGB, wide: number) => { const n: V3 = [(p[2] + q[2]) / 2, (p[3] + q[3]) / 2, 0]; m.quad([[p[0] + p[2] * h, p[1] + p[3] * h, -wide], [q[0] + q[2] * h, q[1] + q[3] * h, -wide], [q[0] + q[2] * h, q[1] + q[3] * h, wide], [p[0] + p[2] * h, p[1] + p[3] * h, wide]], n, UV, col); for (const s of [-1, 1]) m.quad([[p[0] + p[2] * h, p[1] + p[3] * h, s * wide], [q[0] + q[2] * h, q[1] + q[3] * h, s * wide], [q[0] - q[2] * 0.05, q[1] - q[3] * 0.05, s * wide], [p[0] - p[2] * 0.05, p[1] - p[3] * 0.05, s * wide]], [0, 0, s], UV, col) }
      band(a, b, 0.045, [0.16, 0.16, 0.175], w / 2); band(b, c, 0.005, [0.03, 0.03, 0.035], w / 2 - 0.02)
    }
    return m.geometry()
  })
  const o = new THREE.Mesh(belts[0], rubber); o.castShadow = true
  let gone = Math.random()
  return { o, run: (go: number) => { gone += go; o.geometry = belts![Math.floor((((gone / (long / plates)) % 1) + 1) * BELTS) % BELTS] } }
}
const axles = (root: THREE.Group, at: [number, number, number, number, number][], hub: RGB) => {
  const ws = at.map(([x, z, r, w, lugs]) => { const q = wheel(r, w, hub, lugs); q.pivot.position.set(x, r, z); root.add(q.pivot); return q })
  return (p: Pose) => { for (const [i, q] of ws.entries()) { q.o.rotation.z -= p.go / q.r; if (i < 2) q.pivot.rotation.y += ((-p.steer * 0.5 + p.drift * 0.35) - q.pivot.rotation.y) * Math.min(1, p.dt * 14) } }
}
const VEST: RGB = [1, 0.34, 0.03], SKIN: RGB = [0.86, 0.62, 0.45], CLOTH: RGB = [0.07, 0.11, 0.24]
/** Whoever drives: vest with a bright stripe, hard hat, both hands on something, legs forward. */
const driver = (m: Mesher, x: number, y: number, z: number, c: RGB) => {
  hull(m, [[x - 0.17, y], [x + 0.15, y], [x + 0.17, y + 0.24], [x + 0.08, y + 0.41], [x - 0.1, y + 0.41], [x - 0.17, y + 0.26]], z, 0.42, VEST, 0.07)
  slab(m, x - 0.005, y + 0.13, z, 0.355, 0.055, 0.435, [1.1, 1.15, 0.7], 0.02)
  for (const s of [-1, 1]) {
    rod(m, [x + 0.02, y + 0.33, z + s * 0.22], [x + 0.2, y + 0.18, z + s * 0.24], 0.105, VEST); rod(m, [x + 0.19, y + 0.18, z + s * 0.24], [x + 0.4, y + 0.24, z + s * 0.12], 0.09, VEST); slab(m, x + 0.42, y + 0.2, z + s * 0.11, 0.09, 0.09, 0.09, [0.9, 0.88, 0.8], 0.03)
    rod(m, [x + 0.02, y + 0.03, z + s * 0.11], [x + 0.36, y + 0.05, z + s * 0.12], 0.14, CLOTH)
  }
  const at = (r0: number, r1: number, a: number, b: number, col: RGB) => m.drum(x + 0.03, z, y + a, y + b, r0, r1, 14, col)
  at(0.07, 0.07, 0.38, 0.46, SKIN); at(0.11, 0.145, 0.43, 0.5, SKIN); at(0.145, 0.14, 0.5, 0.62, SKIN); slab(m, x + 0.165, y + 0.545, z, 0.02, 0.045, 0.2, [0.05, 0.06, 0.08], 0.008)
  at(0.225, 0.225, 0.6, 0.63, mix(c, 0.8)); at(0.195, 0.185, 0.63, 0.71, c); at(0.185, 0.13, 0.71, 0.79, c); at(0.13, 0.03, 0.79, 0.83, c); slab(m, x + 0.03, y + 0.66, z, 0.36, 0.185, 0.05, mix(c, 0.9), 0.02); hull(m, [[x + 0.15, y + 0.6], [x + 0.33, y + 0.59], [x + 0.33, y + 0.61], [x + 0.15, y + 0.64]], z, 0.3, mix(c, 0.8), 0.01)
}
/** The wheel in front of whoever drives, on its column. */
const helm = (m: Mesher, x: number, y: number, z: number) => { rod(m, [x + 0.14, y - 0.3, z], [x, y, z], 0.045, DARK); for (let i = 0; i < 10; i++) { const P = (k: number): V3 => { const a = (k / 10) * Math.PI * 2; return [x - Math.sin(a) * 0.05, y + Math.sin(a) * 0.12, z + Math.cos(a) * 0.14] }; rod(m, P(i), P(i + 1), 0.03, DARK) } }
const lights = (m: Mesher, front: number, back: number, y0: number, y1: number, z: number) => { for (const s of [-1, 1]) { dial(m, front, y0 + 0.06, s * z, 0.075, 1, LAMP); slab(m, back, y1, s * z, 0.05, 0.1, 0.17, REAR, 0.02) } }

const excavator = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), under = new Mesher(), a = new Mesher(), arm = new THREE.Group()
  slab(under, 0, 0.26, 0, 1.0, 0.18, 0.62, DARK); under.drum(0, 0, 0.42, 0.56, 0.36, 0.34, 18, [0.14, 0.14, 0.16])
  for (const s of [-1, 1]) { hull(under, [[-0.6, 0.16], [0.6, 0.16], [0.72, 0.3], [0.6, 0.44], [-0.6, 0.44], [-0.72, 0.3]], s * 0.5, 0.36, mix(c, 0.4), 0.03); for (const x of [-0.6, -0.2, 0.2, 0.6]) hull(under, ring(x, x ** 2 > 0.3 ? 0.3 : 0.2, x ** 2 > 0.3 ? 0.16 : 0.09), s * 0.5, 0.385, STEEL, 0.02) }
  // the house: engine and counterweight behind, low nose in front
  hull(m, [[-0.98, 0.6], [0.62, 0.56], [0.7, 0.66], [0.66, 0.84], [-0.28, 0.88], [-0.36, 1.18], [-0.86, 1.2], [-1.04, 1.04], [-1.08, 0.72]], 0, 1.2, c, 0.06)
  hull(m, [[-1.12, 0.62], [-0.86, 0.58], [-0.86, 1.02], [-1.0, 1.02], [-1.14, 0.9]], 0, 1.1, mix(c, 0.32), 0.05)
  for (let i = 0; i < 5; i++) slab(m, -0.62 + 0.02, 0.8 + i * 0.07, 0, 0.36, 0.03, 1.215, DARK, 0.01)
  slab(m, -0.15, 0.6, 0, 1.4, 0.07, 1.215, DARK, 0.02); m.drum(-0.66, 0.4, 1.18, 1.46, 0.05, 0.05, 10, STEEL); m.drum(-0.66, 0.4, 1.44, 1.5, 0.065, 0.055, 10, DARK)
  slab(m, 0.02, 0.86, -0.24, 0.5, 0.13, 0.54, DARK); hull(m, [[-0.24, 0.96], [-0.12, 0.96], [-0.16, 1.44], [-0.26, 1.44]], -0.24, 0.46, DARK, 0.03); driver(m, 0.06, 0.98, -0.24, [1, 0.78, 0.04]); helm(m, 0.5, 1.2, -0.24)
  for (const z of [-0.54, 0.06]) { rod(m, [-0.32, 0.9, z], [-0.28, 2.0, z], 0.06, mix(c, 0.45)); rod(m, [0.6, 0.82, z], [0.4, 2.0, z], 0.06, mix(c, 0.45)) }
  hull(m, [[-0.4, 1.98], [0.5, 1.98], [0.46, 2.06], [-0.34, 2.08]], -0.24, 0.74, c, 0.03); m.drum(-0.2, -0.24, 2.08, 2.2, 0.07, 0.06, 10, [1.5, 0.6, 0.05]); lights(m, 0.71, -1.13, 0.68, 0.9, 0.46)
  // carried high, so that whoever drives behind sees at once what this is
  hull(a, [[-0.1, -0.06], [0.12, -0.08], [0.3, 0.62], [0.46, 1.08], [0.98, 1.56], [0.88, 1.74], [0.3, 1.34], [0.06, 0.72]], 0, 0.2, c, 0.03)
  hull(a, [[0.86, 1.78], [1.02, 1.7], [1.12, 1.24], [1.02, 1.2]], 0, 0.16, c, 0.03); for (const [x, y, r] of [[0, 0, 0.12], [0.92, 1.64, 0.11], [1.06, 1.26, 0.085]]) hull(a, ring(x, y, r), 0, 0.27, STEEL, 0.02)
  rod(a, [0.34, 0.12, 0], [0.42, 0.92, 0], 0.1, DARK); rod(a, [0.4, 0.7, 0], [0.46, 1.12, 0], 0.06, [0.8, 0.82, 0.85]); rod(a, [0.3, 1.42, 0], [0.62, 1.74, 0], 0.09, DARK); rod(a, [0.58, 1.7, 0], [0.9, 1.84, 0], 0.055, [0.8, 0.82, 0.85])
  hull(a, [[0.94, 1.32], [1.18, 1.34], [1.4, 1.2], [1.42, 1.02], [1.3, 0.94], [1.32, 1.08], [1.18, 1.2], [1.02, 1.14]], 0, 0.62, mix(STEEL, 0.75), 0.025); for (const s of [-1, 1]) hull(a, [[0.94, 1.32], [1.18, 1.34], [1.4, 1.2], [1.42, 1.02], [1.3, 0.94], [1.06, 1.06]], s * 0.3, 0.04, mix(STEEL, 0.6), 0.01)
  for (const z of [-0.24, -0.08, 0.08, 0.24]) hull(a, [[1.28, 0.98], [1.42, 1.0], [1.34, 0.84]], z, 0.08, [0.88, 0.88, 0.84], 0.015)
  arm.add(mesh(a)); arm.position.set(0.42, 0.84, 0.32); body.add(mesh(m), arm); root.add(mesh(under), body)
  const run = [-1, 1].map(s => { const t = crawler(); t.o.position.z = s * 0.5; root.add(t.o); return t })
  return { root, body, pose: p => { run[0].run(p.go * (1 + p.steer * 0.25)); run[1].run(p.go * (1 - p.steer * 0.25)); const e = Math.min(1, p.dt * 10); arm.rotation.z += ((p.air ? 0.18 : p.boost ? -0.3 : p.squash * -0.3 + Math.sin(p.time * 11) * 0.012) - arm.rotation.z) * e; arm.rotation.y += (-p.steer * 0.25 - arm.rotation.y) * e * 0.5 } }
}

const tractor = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), CREAM: RGB = [0.95, 0.9, 0.74]
  hull(m, [[-0.08, 0.5], [0.96, 0.52], [1.04, 0.66], [1.0, 0.9], [0.84, 1.0], [-0.08, 1.1]], 0, 0.54, c, 0.08)
  hull(m, [[0.98, 0.58], [1.07, 0.66], [1.03, 0.88], [0.94, 0.9]], 0, 0.42, DARK, 0.03); for (let i = 0; i < 4; i++) slab(m, 1.055 - i * 0.008, 0.62 + i * 0.065, 0, 0.03, 0.03, 0.38, STEEL, 0.01)
  for (const s of [-1, 1]) { hull(m, [[0.06, 0.8], [0.84, 0.76], [0.8, 0.84], [0.06, 0.9]], s * 0.272, 0.02, CREAM, 0.008); for (let i = 0; i < 4; i++) slab(m, 0.14 + i * 0.1, 0.62, s * 0.27, 0.05, 0.12, 0.02, DARK, 0.008) }
  slab(m, -0.32, 0.42, 0, 0.86, 0.3, 0.58, DARK); slab(m, 0.62, 0.36, 0, 0.3, 0.16, 0.44, DARK); rod(m, [0.72, 0.36, -0.5], [0.72, 0.36, 0.5], 0.09, STEEL)
  slab(m, -0.5, 0.72, 0, 0.44, 0.13, 0.48, DARK, 0.05); hull(m, [[-0.78, 0.8], [-0.66, 0.8], [-0.7, 1.28], [-0.82, 1.28]], 0, 0.46, DARK, 0.04); driver(m, -0.46, 0.84, 0, CREAM); helm(m, -0.02, 1.18, 0)
  // round mudguards over the big wheels
  for (const s of [-1, 1]) { const N = 9, arc = (r: number) => Array.from({ length: N + 1 }, (_, i): [number, number] => { const a = 0.12 * Math.PI + (i / N) * 0.86 * Math.PI; return [-0.52 + Math.cos(a) * r, 0.55 + Math.sin(a) * r] }); hull(m, [...arc(0.68), ...arc(0.62).reverse()], s * 0.6, 0.42, c, 0.02); rod(m, [-0.98, 0.98, s * 0.46], [-0.88, 2.04, s * 0.46], 0.055, DARK); rod(m, [0.02, 1.06, s * 0.34], [-0.1, 2.04, s * 0.46], 0.055, DARK) }
  hull(m, [[-1.0, 2.02], [0.04, 2.02], [0.0, 2.1], [-0.4, 2.13], [-0.94, 2.1]], 0, 1.14, c, 0.035); m.drum(0.56, 0.17, 1.0, 1.52, 0.05, 0.045, 10, STEEL); m.drum(0.56, 0.17, 1.2, 1.42, 0.075, 0.075, 10, DARK); hull(m, [[0.5, 1.52], [0.62, 1.52], [0.55, 1.64], [0.49, 1.62]], 0.17, 0.09, STEEL, 0.02)
  for (const s of [-1, 1]) { dial(m, 1.045, 0.93, s * 0.17, 0.07, 1, LAMP); slab(m, -1.14, 0.98, s * 0.6, 0.05, 0.1, 0.2, REAR, 0.02) }
  slab(m, -0.92, 0.42, 0, 0.3, 0.12, 0.16, STEEL)
  body.add(mesh(m)); root.add(body)
  const roll = axles(root, [[0.72, -0.52, 0.33, 0.24, 0.07], [0.72, 0.52, 0.33, 0.24, 0.07], [-0.52, -0.6, 0.56, 0.38, 0.08], [-0.52, 0.6, 0.56, 0.38, 0.08]], CREAM)
  return { root, body, pose: roll }
}

const forklift = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), f = new Mesher(), forks = new THREE.Group(), RAIL: RGB = [0.16, 0.17, 0.19], AMBER: RGB = [1, 0.66, 0.03]
  hull(m, [[-0.9, 0.3], [0.5, 0.3], [0.56, 0.42], [0.5, 0.72], [0.2, 0.74], [0.12, 0.66], [-0.36, 0.66], [-0.46, 1.02], [-0.92, 1.06], [-1.02, 0.9], [-1.02, 0.42]], 0, 1.02, c, 0.07)
  hull(m, [[-1.1, 0.36], [-0.9, 0.32], [-0.9, 1.0], [-1.04, 1.0], [-1.12, 0.86]], 0, 1.04, mix(c, 0.3), 0.06)
  // warning stripes on the counterweight
  for (let i = 0; i < 6; i++) { const z = -0.4 + i * 0.16; m.quad([[-1.125, 0.5, z - 0.07], [-1.125, 0.5, z + 0.01], [-1.125, 0.66, z + 0.09], [-1.125, 0.66, z + 0.01]], [-1, 0, 0], UV, AMBER) }
  slab(m, -0.12, 0.66, 0, 0.46, 0.15, 0.54, DARK); hull(m, [[-0.4, 0.8], [-0.28, 0.8], [-0.32, 1.28], [-0.42, 1.28]], 0, 0.48, DARK, 0.04); driver(m, -0.06, 0.82, 0, [0.96, 0.96, 0.96]); helm(m, 0.36, 1.12, 0)
  for (const s of [-1, 1]) { rod(m, [0.48, 0.7, s * 0.45], [0.22, 2.02, s * 0.43], 0.07, RAIL); rod(m, [-0.84, 1.04, s * 0.45], [-0.66, 2.02, s * 0.43], 0.07, RAIL); slab(m, 0.68, 0.16, s * 0.31, 0.12, 1.94, 0.09, RAIL, 0.02); slab(m, 0.7, 0.2, s * 0.2, 0.08, 1.74, 0.05, STEEL, 0.015); rod(m, [0.42, 0.52, s * 0.4], [0.64, 1.0, s * 0.33], 0.06, STEEL) }
  slab(m, -0.22, 2.0, 0, 0.98, 0.05, 0.06, RAIL); for (const s of [-1, 1]) slab(m, -0.22, 2.0, s * 0.43, 0.98, 0.06, 0.07, RAIL); for (let i = 0; i < 6; i++) slab(m, -0.64 + i * 0.168, 2.01, 0, 0.055, 0.045, 0.88, RAIL, 0.015)
  slab(m, 0.68, 2.02, 0, 0.12, 0.1, 0.72, RAIL, 0.02); m.drum(0.68, 0, 0.3, 1.5, 0.05, 0.05, 10, STEEL); m.drum(-0.5, 0.24, 2.05, 2.1, 0.08, 0.08, 10, DARK); m.drum(-0.5, 0.24, 2.1, 2.22, 0.075, 0.055, 10, [1.7, 0.62, 0.04]); lights(m, 0.57, -1.12, 0.5, 0.86, 0.4)
  for (const y of [0, 0.5]) slab(f, 0.02, y, 0, 0.08, 0.12, 0.88, STEEL, 0.02); for (const z of [-0.36, -0.12, 0.12, 0.36]) slab(f, 0.03, 0.08, z, 0.05, 0.92, 0.05, STEEL, 0.012); slab(f, 0.03, 0.96, 0, 0.06, 0.06, 0.8, STEEL, 0.015)
  for (const s of [-1, 1]) hull(f, [[0.04, 0], [0.92, 0.0], [0.94, 0.02], [0.14, 0.07], [0.13, 0.52], [0.05, 0.52]], s * 0.26, 0.14, mix(STEEL, 0.8), 0.012)
  forks.add(mesh(f)); forks.position.set(0.77, 0.26, 0); body.add(mesh(m), forks); root.add(body)
  const roll = axles(root, [[0.5, -0.54, 0.32, 0.26, 0.03], [0.5, 0.54, 0.32, 0.26, 0.03], [-0.64, -0.54, 0.29, 0.24, 0.03], [-0.64, 0.54, 0.29, 0.24, 0.03]], [0.92, 0.92, 0.9])
  return { root, body, pose: p => { roll(p); forks.position.y += ((p.air ? 1.0 : p.boost ? 0.62 : 0.24 + p.squash * 0.05) - forks.position.y) * Math.min(1, p.dt * 7) } }
}

const walker = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), LIMB: RGB = [0.1, 0.11, 0.13], GLOW: RGB = [0.25, 1.3, 1.8]
  hull(m, [[-0.72, 0.78], [-0.6, 0.68], [0.56, 0.68], [0.7, 0.78], [0.66, 0.98], [0.5, 1.05], [-0.56, 1.05], [-0.72, 0.96]], 0, 0.5, c, 0.08)
  slab(m, 0, 0.72, 0, 1.0, 0.1, 0.53, LIMB, 0.03); for (const s of [-1, 1]) { slab(m, 0, 0.88, s * 0.252, 0.72, 0.03, 0.02, GLOW, 0.008); for (const x of [-0.5, 0.5]) hull(m, ring(x, 0.84, 0.15, 14), s * 0.29, 0.14, LIMB, 0.03) }
  // head: a round snout with a lit visor and two ears
  hull(m, [[0.64, 0.82], [0.9, 0.78], [1.0, 0.86], [0.98, 1.0], [0.84, 1.1], [0.66, 1.06]], 0, 0.42, LIMB, 0.06); hull(m, [[0.965, 0.9], [1.012, 0.88], [1.0, 0.98], [0.94, 1.02]], 0, 0.34, GLOW, 0.015); for (const s of [-1, 1]) hull(m, [[0.7, 1.06], [0.82, 1.08], [0.72, 1.24]], s * 0.15, 0.06, c, 0.015)
  for (const s of [-1, 1]) rod(m, [0.5, 1.02, s * 0.18], [0.44, 1.32, s * 0.26], 0.045, STEEL); rod(m, [0.44, 1.32, -0.32], [0.44, 1.32, 0.32], 0.055, DARK)
  hull(m, [[-0.44, 1.04], [0.24, 1.04], [0.2, 1.13], [-0.3, 1.15], [-0.36, 1.42], [-0.46, 1.42]], 0, 0.34, DARK, 0.04); driver(m, -0.08, 1.12, 0, c); hull(m, [[-0.72, 0.94], [-0.6, 1.02], [-0.86, 1.24], [-0.9, 1.2]], 0, 0.06, LIMB, 0.015)
  for (const s of [-1, 1]) slab(m, -0.725, 0.84, s * 0.15, 0.04, 0.07, 0.12, REAR, 0.015)
  body.add(mesh(m)); root.add(body)
  const legs = [[0.52, -1, 0], [0.52, 1, 0.5], [-0.52, -1, 0.5], [-0.52, 1, 0]].map(([x, s, phase]) => {
    const hip = new THREE.Group(), knee = new THREE.Group(), up = new Mesher(), low = new Mesher()
    hull(up, ring(0, 0, 0.14, 14), 0, 0.17, c, 0.03); hull(up, [[-0.1, 0.06], [0.1, 0.02], [-0.04, -0.4], [-0.21, -0.38]], 0, 0.14, c, 0.035); hull(up, ring(-0.14, -0.38, 0.085), 0, 0.17, LIMB, 0.02)
    hull(low, [[-0.055, 0.02], [0.055, 0.02], [0.15, -0.36], [0.08, -0.38]], 0, 0.09, STEEL, 0.02); hull(low, ring(0.12, -0.385, 0.075, 10), 0, 0.14, DARK, 0.025)
    knee.position.set(-0.14, -0.38, 0); knee.add(mesh(low)); hip.position.set(x, 0.84, s * 0.4); hip.add(mesh(up), knee); root.add(hip)
    return { hip, knee, phase }
  })
  let run = 0
  return { root, body, pose: p => {
    run += p.go / 1.9
    const e = Math.min(1, p.dt * 18), stride = Math.min(1, p.pace * 1.4)
    body.position.y += Math.abs(Math.sin(run * Math.PI)) * 0.05 * stride
    for (const l of legs) {
      const a = (run + l.phase) * Math.PI * 2, swing = p.air ? 0.7 : Math.sin(a) * 0.62 * stride, bend = p.air ? -0.8 : Math.max(0, Math.cos(a)) * -0.85 * stride
      l.hip.rotation.z += (swing - l.hip.rotation.z) * e; l.knee.rotation.z += (bend - l.knee.rotation.z) * e
      l.hip.rotation.y += (-p.steer * 0.25 + p.drift * 0.2 - l.hip.rotation.y) * e
    }
  } }
}

export const build = (kind: number, colour: number): Machine => [excavator, tractor, forklift, walker][kind % 4](COLOURS[colour % COLOURS.length])
