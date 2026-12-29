import * as THREE from 'three'
import { Mesher, type RGB } from '../mesher'

const DARK: RGB = [0.05, 0.05, 0.055], STEEL: RGB = [0.42, 0.44, 0.47], GLASS: RGB = [0.08, 0.13, 0.17]
const mix = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]
const paintMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12, clearcoat: 0.7, clearcoatRoughness: 0.25 })

/** A machine to drive: nose along +x, about 2 m long, standing on y = 0. */
export type Machine = { root: THREE.Group; body: THREE.Group; wheels: THREE.Object3D[]; front: THREE.Object3D[]; arm: THREE.Group | null }

const wheel = (r: number, w: number, hub: RGB) => {
  const g = new THREE.CylinderGeometry(r, r, w, 18).rotateX(Math.PI / 2), h = new THREE.CylinderGeometry(r * 0.5, r * 0.5, w * 1.06, 10).rotateX(Math.PI / 2)
  const o = new THREE.Group()
  o.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.9 })), new THREE.Mesh(h, new THREE.MeshStandardMaterial({ color: new THREE.Color(...hub), roughness: 0.5 })))
  const lug = new Mesher()
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); lug.quad([[c * r * 1.05 - s * 0.05, s * r * 1.05 + c * 0.05, -w / 2], [c * r * 1.05 + s * 0.05, s * r * 1.05 - c * 0.05, -w / 2], [c * r * 1.05 + s * 0.05, s * r * 1.05 - c * 0.05, w / 2], [c * r * 1.05 - s * 0.05, s * r * 1.05 + c * 0.05, w / 2]], [c, s, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.09, 0.09, 0.1]) }
  o.add(new THREE.Mesh(lug.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })))
  o.traverse(x => { x.castShadow = true })
  return o
}
const driver = (m: Mesher, x: number, y: number, z: number, helmet: RGB) => {
  m.box(x, y, z, 0.3, 0.36, 0.42, 0, [0.12, 0.2, 0.42]); m.drum(x + 0.02, z, y + 0.36, y + 0.56, 0.13, 0.13, 10, [0.86, 0.66, 0.5]); m.drum(x + 0.02, z, y + 0.52, y + 0.64, 0.2, 0.17, 12, helmet); m.drum(x + 0.02, z, y + 0.64, y + 0.72, 0.17, 0.06, 12, helmet); m.box(x + 0.16, y + 0.51, z, 0.16, 0.03, 0.26, 0, helmet)
}

export const excavator = (c: RGB): Machine => {
  const root = new THREE.Group(), body = new THREE.Group(), m = new Mesher(), under = new Mesher()
  // wheels instead of crawler tracks keep it lively at speed
  under.box(0, 0.34, 0, 1.7, 0.2, 0.62, 0, DARK)
  m.box(-0.1, 0.56, 0, 1.55, 0.3, 1.2, 0, c); m.box(-0.62, 0.86, 0, 0.62, 0.42, 1.16, 0, c); m.box(-0.94, 0.72, 0, 0.14, 0.44, 1.0, 0, mix(c, 0.35)); m.box(-0.62, 1.28, 0.36, 0.1, 0.26, 0.1, 0, STEEL)
  for (const s of [-1, 1]) m.box(-0.1, 0.6, s * 0.605, 1.3, 0.1, 0.02, 0, DARK)
  m.box(0.16, 0.86, -0.26, 0.74, 0.12, 0.6, 0, DARK); driver(m, 0.02, 0.92, -0.26, [1, 0.72, 0.02])
  for (const [x, z] of [[-0.22, -0.54], [-0.22, 0.02], [0.5, -0.54], [0.5, 0.02]]) m.box(x, 0.86, z, 0.05, 0.98, 0.05, 0, mix(c, 0.45))
  m.box(0.14, 1.84, -0.26, 0.86, 0.06, 0.66, 0, c); m.box(-0.23, 1.0, -0.26, 0.03, 0.6, 0.5, 0, GLASS)
  const arm = new THREE.Group(), a = new Mesher(), tube = (x0: number, y0: number, x1: number, y1: number, w: number, k: RGB) => {
    const l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * (w / 2), ny = ((x1 - x0) / l) * (w / 2), P = (x: number, y: number, z: number): [number, number, number] => [x, y, z], d = w * 0.42
    a.quad([P(x0 + nx, y0 + ny, -d), P(x1 + nx, y1 + ny, -d), P(x1 + nx, y1 + ny, d), P(x0 + nx, y0 + ny, d)], [nx, ny, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], k)
    a.quad([P(x0 - nx, y0 - ny, -d), P(x1 - nx, y1 - ny, -d), P(x1 - nx, y1 - ny, d), P(x0 - nx, y0 - ny, d)], [-nx, -ny, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], k)
    for (const s of [-1, 1]) a.quad([P(x0 + nx, y0 + ny, s * d), P(x1 + nx, y1 + ny, s * d), P(x1 - nx, y1 - ny, s * d), P(x0 - nx, y0 - ny, s * d)], [0, 0, s], [[0, 0], [1, 0], [1, 1], [0, 1]], k)
  }
  tube(0, 0, 0.62, 0.66, 0.24, c); tube(0.56, 0.68, 1.12, 0.44, 0.2, c); tube(0.1, 0.32, 0.6, 0.8, 0.08, STEEL)
  a.box(1.16, 0.06, 0, 0.3, 0.34, 0.5, 0, STEEL); for (const z of [-0.2, -0.07, 0.07, 0.2]) a.box(1.33, 0.02, z, 0.1, 0.07, 0.06, 0, [0.7, 0.7, 0.68])
  arm.add(new THREE.Mesh(a.geometry(), paintMat)); arm.position.set(0.5, 0.86, 0.32)
  body.add(new THREE.Mesh(m.geometry(), paintMat), arm)
  const wheels = [[0.68, -0.56], [0.68, 0.56], [-0.62, -0.58], [-0.62, 0.58]].map(([x, z]) => { const w = wheel(0.36, 0.3, c), pivot = new THREE.Group(); pivot.position.set(x, 0.36, z); pivot.add(w); root.add(pivot); return pivot })
  root.add(new THREE.Mesh(under.geometry(), paintMat), body)
  root.traverse(x => { if (x instanceof THREE.Mesh) { x.castShadow = true; x.receiveShadow = true } })
  return { root, body, wheels, front: wheels.slice(0, 2), arm }
}
