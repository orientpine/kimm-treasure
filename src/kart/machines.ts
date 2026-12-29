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
const wheels = new Map<string, THREE.BufferGeometry>()
const wheel = (r: number, w: number, hub: RGB) => {
  const key = [r, w, ...hub].join()
  let g = wheels.get(key)
  if (!g) {
    const m = new Mesher(), n = 16, P = (a: number, q: number, z: number): V3 => [Math.cos(a) * q, Math.sin(a) * q, z]
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, c = (a + b) / 2, k = i % 2 ? r : r * 0.93
      m.quad([P(a, k, -w / 2), P(b, k, -w / 2), P(b, k, w / 2), P(a, k, w / 2)], [Math.cos(c), Math.sin(c), 0], [[0, 0], [1, 0], [1, 1], [0, 1]], i % 2 ? [0.07, 0.07, 0.08] : TYRE)
      for (const s of [-1, 1]) { m.quad([P(a, k, s * w / 2), P(b, k, s * w / 2), P(b, r * 0.56, s * w / 2), P(a, r * 0.56, s * w / 2)], [0, 0, s], [[0, 0], [1, 0], [1, 1], [0, 1]], TYRE); m.quad([P(a, r * 0.56, s * w * 0.46), P(b, r * 0.56, s * w * 0.46), P(b, 0.02, s * w * 0.56), P(a, 0.02, s * w * 0.56)], [0, 0, s], [[0, 0], [1, 0], [1, 1], [0, 1]], i % 4 ? hub : mix(hub, 0.55)) }
    }
    wheels.set(key, g = m.geometry())
  }
  const o = new THREE.Mesh(g, rubber), pivot = new THREE.Group()
  o.castShadow = true; pivot.add(o)
  return { pivot, o, r }
}
const axles = (root: THREE.Group, at: [number, number, number, number][], hub: RGB) => {
  const ws = at.map(([x, z, r, w]) => { const q = wheel(r, w, hub); q.pivot.position.set(x, r, z); root.add(q.pivot); return q })
  return (p: Pose) => { for (const [i, q] of ws.entries()) { q.o.rotation.z -= p.go / q.r; if (i < 2) q.pivot.rotation.y += ((-p.steer * 0.5 + p.drift * 0.35) - q.pivot.rotation.y) * Math.min(1, p.dt * 14) } }
}
const driver = (m: Mesher, x: number, y: number, z: number, c: RGB) => {
  m.box(x, y, z, 0.34, 0.4, 0.46, 0, [0.95, 0.42, 0.04]); m.box(x + 0.01, y + 0.1, z, 0.345, 0.07, 0.465, 0, [0.9, 0.92, 0.6])
  m.drum(x + 0.03, z, y + 0.4, y + 0.62, 0.14, 0.14, 10, [0.86, 0.66, 0.5]); m.drum(x + 0.03, z, y + 0.58, y + 0.72, 0.21, 0.19, 12, c); m.drum(x + 0.03, z, y + 0.72, y + 0.82, 0.19, 0.07, 12, c); m.box(x + 0.2, y + 0.575, z, 0.16, 0.03, 0.28, 0, c)
  for (const s of [-1, 1]) rod(m, [x + 0.05, y + 0.3, z + s * 0.24], [x + 0.38, y + 0.2, z + s * 0.1], 0.09, [0.95, 0.42, 0.04])
}
const lights = (m: Mesher, front: number, back: number, y0: number, y1: number, z: number) => { for (const s of [-1, 1]) { m.box(front, y0, s * z, 0.05, 0.12, 0.16, 0, LAMP); m.box(back, y1, s * z, 0.04, 0.1, 0.18, 0, REAR) } }

const excavator = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), under = new Mesher(), a = new Mesher(), arm = new THREE.Group()
  under.box(0, 0.34, 0, 1.7, 0.2, 0.62, 0, DARK)
  m.box(-0.1, 0.56, 0, 1.55, 0.3, 1.24, 0, c); m.box(-0.62, 0.86, 0, 0.62, 0.36, 1.2, 0, c); m.box(-0.96, 0.7, 0, 0.16, 0.46, 1.06, 0, mix(c, 0.35)); m.drum(-0.62, 0.42, 1.22, 1.5, 0.05, 0.05, 8, STEEL)
  for (let i = 0; i < 5; i++) m.box(-1.045, 0.76 + i * 0.08, 0, 0.01, 0.035, 0.7, 0, DARK)
  for (const s of [-1, 1]) m.box(-0.1, 0.62, s * 0.625, 1.3, 0.09, 0.02, 0, DARK)
  m.box(0.05, 0.86, -0.24, 0.5, 0.14, 0.56, 0, DARK); m.box(-0.18, 1.0, -0.24, 0.1, 0.42, 0.5, 0, DARK); driver(m, 0.06, 0.98, -0.24, [1, 0.8, 0.05])
  for (const z of [-0.52, 0.04]) rod(m, [-0.3, 0.9, z], [-0.26, 1.98, z], 0.05, mix(c, 0.45)), rod(m, [0.52, 0.86, z], [0.34, 1.98, z], 0.05, mix(c, 0.45))
  m.box(0.04, 1.96, -0.24, 0.8, 0.06, 0.7, 0, c); lights(m, 0.69, -1.05, 0.64, 1.14, 0.44)
  // carried high, so that whoever drives behind sees at once what this is
  rod(a, [0, 0, 0], [0.2, 1.2, 0], 0.24, c); rod(a, [0.16, 1.16, 0], [0.86, 1.74, 0], 0.2, c); rod(a, [-0.1, 0.3, 0], [0.02, 1.16, 0], 0.09, STEEL); rod(a, [0.24, 1.42, 0], [0.7, 1.82, 0], 0.08, STEEL)
  a.box(0.98, 1.38, 0, 0.36, 0.4, 0.66, 0, STEEL); a.box(1.0, 1.44, 0, 0.36, 0.34, 0.56, 0, DARK); for (const z of [-0.26, -0.09, 0.09, 0.26]) a.box(1.18, 1.32, z, 0.12, 0.08, 0.08, 0, [0.85, 0.85, 0.82])
  arm.add(mesh(a)); arm.position.set(0.5, 0.86, 0.32); body.add(mesh(m), arm); root.add(mesh(under), body)
  const roll = axles(root, [[0.68, -0.58, 0.36, 0.3], [0.68, 0.58, 0.36, 0.3], [-0.62, -0.6, 0.38, 0.32], [-0.62, 0.6, 0.38, 0.32]], c)
  return { root, body, pose: p => { roll(p); const e = Math.min(1, p.dt * 10); arm.rotation.z += ((p.air ? 0.18 : p.boost ? -0.3 : p.squash * -0.3 + Math.sin(p.time * 11) * 0.012) - arm.rotation.z) * e; arm.rotation.y += (-p.steer * 0.25 - arm.rotation.y) * e * 0.5 } }
}

const tractor = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), CREAM: RGB = [0.92, 0.88, 0.74]
  m.box(0.45, 0.5, 0, 1.05, 0.46, 0.54, 0, c); m.box(0.42, 0.94, 0, 0.98, 0.1, 0.46, 0, mix(c, 0.8)); m.box(0.985, 0.52, 0, 0.04, 0.42, 0.48, 0, DARK); for (let i = 0; i < 4; i++) m.box(1.01, 0.56 + i * 0.09, 0, 0.02, 0.035, 0.42, 0, STEEL)
  m.box(-0.3, 0.42, 0, 0.8, 0.3, 0.6, 0, DARK); m.box(-0.52, 0.72, 0, 0.4, 0.14, 0.5, 0, DARK); m.box(-0.72, 0.84, 0, 0.09, 0.42, 0.48, 0, DARK); driver(m, -0.46, 0.84, 0, CREAM)
  for (const s of [-1, 1]) { m.box(-0.52, 1.12, s * 0.58, 0.9, 0.07, 0.4, 0, c); m.box(-0.06, 0.84, s * 0.58, 0.07, 0.3, 0.38, 0, c); m.box(-1.0, 0.86, s * 0.58, 0.07, 0.3, 0.38, 0, c); rod(m, [-0.92, 1.15, s * 0.5], [-0.86, 2.02, s * 0.46], 0.05, DARK); rod(m, [0.0, 0.95, s * 0.4], [-0.1, 2.02, s * 0.46], 0.05, DARK) }
  m.box(-0.48, 2.0, 0, 1.0, 0.07, 1.12, 0, c); m.drum(0.52, 0.2, 1.02, 1.6, 0.045, 0.045, 8, STEEL); m.drum(0.52, 0.2, 1.6, 1.68, 0.06, 0.05, 8, DARK); lights(m, 1.03, -1.02, 0.86, 0.98, 0.2)
  body.add(mesh(m)); root.add(body)
  const roll = axles(root, [[0.72, -0.52, 0.31, 0.24], [0.72, 0.52, 0.31, 0.24], [-0.52, -0.6, 0.55, 0.36], [-0.52, 0.6, 0.55, 0.36]], CREAM)
  return { root, body, pose: roll }
}

const forklift = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), f = new Mesher(), forks = new THREE.Group()
  m.box(-0.12, 0.34, 0, 1.4, 0.34, 0.98, 0, c); m.box(-0.62, 0.66, 0, 0.62, 0.42, 1.06, 0, c); m.box(-0.98, 0.4, 0, 0.14, 0.62, 1.0, 0, DARK); for (const y of [0.5, 0.7, 0.9]) m.box(-1.055, y, 0, 0.015, 0.08, 0.9, 0, [1, 0.72, 0.05])
  m.box(-0.12, 0.68, 0, 0.44, 0.16, 0.56, 0, DARK); m.box(-0.34, 0.84, 0, 0.09, 0.46, 0.5, 0, DARK); driver(m, -0.06, 0.82, 0, [0.95, 0.95, 0.95])
  for (const s of [-1, 1]) { rod(m, [0.42, 0.66, s * 0.44], [0.2, 2.0, s * 0.42], 0.06, DARK); rod(m, [-0.82, 1.04, s * 0.46], [-0.62, 2.0, s * 0.42], 0.06, DARK); m.box(0.68, 0.24, s * 0.3, 0.09, 1.86, 0.1, 0, [0.2, 0.21, 0.23]) }
  for (let i = 0; i < 5; i++) m.box(-0.62 + i * 0.205, 1.98, 0, 0.06, 0.05, 0.9, 0, DARK)
  m.box(0.68, 1.96, 0, 0.1, 0.1, 0.72, 0, [0.2, 0.21, 0.23]); lights(m, 0.6, -1.06, 0.98, 0.98, 0.44)
  f.box(0.02, 0, 0, 0.07, 0.62, 0.86, 0, STEEL); for (const s of [-1, 1]) f.box(0.44, 0, s * 0.27, 0.86, 0.06, 0.14, 0, STEEL)
  forks.add(mesh(f)); forks.position.set(0.76, 0.26, 0); body.add(mesh(m), forks); root.add(body)
  const roll = axles(root, [[0.56, -0.54, 0.31, 0.26], [0.56, 0.54, 0.31, 0.26], [-0.62, -0.54, 0.3, 0.26], [-0.62, 0.54, 0.3, 0.26]], [0.9, 0.9, 0.88])
  return { root, body, pose: p => { roll(p); forks.position.y += ((p.air ? 1.1 : p.boost ? 0.62 : 0.24 + p.squash * 0.05) - forks.position.y) * Math.min(1, p.dt * 7) } }
}

const walker = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), LIMB: RGB = [0.12, 0.13, 0.15]
  m.box(0, 0.72, 0, 1.36, 0.3, 0.5, 0, c); m.box(0, 0.68, 0, 1.1, 0.06, 0.56, 0, DARK); m.box(0.78, 0.78, 0, 0.34, 0.26, 0.4, 0, LIMB); m.box(0.955, 0.86, 0, 0.02, 0.09, 0.32, 0, [0.2, 1.1, 1.5]); m.box(-0.74, 0.8, 0, 0.12, 0.16, 0.34, 0, LIMB)
  rod(m, [0.62, 1.02, -0.2], [0.5, 1.34, -0.24], 0.04, STEEL); rod(m, [0.62, 1.02, 0.2], [0.5, 1.34, 0.24], 0.04, STEEL); rod(m, [0.5, 1.34, -0.3], [0.5, 1.34, 0.3], 0.05, DARK)
  m.box(-0.1, 1.02, 0, 0.52, 0.12, 0.36, 0, DARK); m.box(-0.38, 1.1, 0, 0.09, 0.36, 0.36, 0, DARK); driver(m, -0.08, 1.12, 0, c); m.box(-0.8, 0.9, 0.18, 0.03, 0.06, 0.1, 0, REAR); m.box(-0.8, 0.9, -0.18, 0.03, 0.06, 0.1, 0, REAR)
  body.add(mesh(m)); root.add(body)
  const legs = [[0.52, -1, 0], [0.52, 1, 0.5], [-0.52, -1, 0.5], [-0.52, 1, 0]].map(([x, s, phase]) => {
    const hip = new THREE.Group(), knee = new THREE.Group(), up = new Mesher(), low = new Mesher()
    up.drum(0, 0, -0.09, 0.09, 0.13, 0.13, 10, c); rod(up, [0, 0, 0], [-0.14, -0.38, 0], 0.13, LIMB); rod(low, [0, 0, 0], [0.12, -0.36, 0], 0.08, STEEL); low.box(0.13, -0.42, 0, 0.16, 0.08, 0.13, 0, DARK)
    knee.position.set(-0.14, -0.38, 0); knee.add(mesh(low)); hip.position.set(x, 0.82, s * 0.36); hip.add(mesh(up), knee); root.add(hip)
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
