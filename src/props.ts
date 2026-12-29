import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { campus, edgeDist, heightAt, inPoly, type Pt } from '../shared/campus'
import { onCourse } from '../shared/course-clear'
import { solarCells } from './buildings'
import { gate } from './gate'
import type { Textures } from './ground'
import { Mesher, type RGB, type V3 } from './mesher'
import { BRIDGE, columns, posts, SEAT_YAW, SEATS, SOLAR } from '../shared/obstacles'
import { quality } from './quality'
import { testBed } from './testbed'

const mat4 = (x: number, y: number, z: number, yaw = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s, s))
const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[], shadow = true) => {
  const im = new THREE.InstancedMesh(geo, mat, ms.length)
  ms.forEach((m, i) => im.setMatrixAt(i, m))
  im.castShadow = shadow
  im.receiveShadow = true
  im.computeBoundingSphere()
  return im
}

const cars = () => {
  const profile = (pts: [number, number][], width: number, bevel: number) => {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)))
    const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 })
    g.translate(0, 0, -width / 2 + bevel)
    return g
  }
  const body = profile([[-2.2, 0.32], [2.15, 0.32], [2.22, 0.6], [2.1, 0.78], [1.15, 0.93], [-1.75, 0.98], [-2.25, 0.92], [-2.28, 0.55]], 1.82, 0.09)
  const cabin = profile([[1.12, 0.92], [0.35, 1.4], [-0.95, 1.43], [-1.75, 0.97]], 1.56, 0.12)
  const roof = profile([[0.28, 1.42], [-0.05, 1.475], [-0.75, 1.475], [-0.98, 1.44]], 1.42, 0.05)
  const wheels = new Mesher()
  for (const x of [-1.38, 1.4]) for (const z of [-0.82, 0.82]) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, b = ((i + 1) / 12) * Math.PI * 2, r = 0.33, s = Math.sign(z), o = z + s * 0.1, P = (t: number, rr: number, zz: number): V3 => [x + Math.cos(t) * rr, 0.33 + Math.sin(t) * rr, zz]
    wheels.quad([P(a, r, o), P(b, r, o), P(b, r, o - s * 0.24), P(a, r, o - s * 0.24)], [Math.cos(a), Math.sin(a), 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.03, 0.03, 0.03])
    wheels.quad([P(a, r, o), P(b, r, o), P(b, 0.21, o), P(a, 0.21, o)], [0, 0, s], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.03, 0.03, 0.03])
    wheels.quad([P(a, 0.21, o - s * 0.02), P(b, 0.21, o - s * 0.02), P(b, 0.02, o), P(a, 0.02, o)], [0, 0, s], [[0, 0], [1, 0], [1, 1], [0, 1]], i % 2 ? [0.6, 0.61, 0.63] : [0.3, 0.31, 0.33])
  }
  for (const s of [-1, 1]) {
    wheels.box(2.17, 0.6, s * 0.62, 0.1, 0.14, 0.36, 0, [0.95, 0.96, 1]); wheels.box(-2.25, 0.68, s * 0.64, 0.08, 0.14, 0.34, 0, [0.6, 0.03, 0.03])
  }
  wheels.box(2.23, 0.42, 0, 0.05, 0.16, 0.9, 0, [0.05, 0.05, 0.05]); wheels.box(-2.31, 0.45, 0, 0.03, 0.12, 0.5, 0, [0.9, 0.9, 0.9])
  const ms = campus.cars.map(([x, z, a]) => mat4(x, heightAt(x, z), z, a + Math.PI / 2))
  const paint = new THREE.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 })
  const colors = ['#e9eaea', '#d6d8da', '#1b1d20', '#6b7075', '#23344f', '#8f1d1d'].map(c => new THREE.Color(c))
  const out = [instanced(mergeGeometries([body, roof]), paint, ms), instanced(cabin, new THREE.MeshStandardMaterial({ color: 0x39454d, roughness: 0.05, metalness: 0.85, envMapIntensity: 1.4 }), ms), instanced(wheels.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), ms, false)]
  campus.cars.forEach((c, i) => out[0].setColorAt(i, colors[c[3]]))
  return out
}

const CONC: RGB = [0.68, 0.67, 0.64]

const street = (tex: Textures) => {
  const group = new THREE.Group(), lamps: THREE.Matrix4[] = []
  for (const r of campus.roads) if (r.kind === 'main') {
    let run = 0, next = 8, side = 1
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], L = Math.hypot(bx - ax, bz - az)
      while (next < run + L) {
        const t = (next - run) / L, nx = -(bz - az) / L, nz = (bx - ax) / L, x = ax + (bx - ax) * t + nx * side * (r.w / 2 + 0.9), z = az + (bz - az) * t + nz * side * (r.w / 2 + 0.9)
        if (!onCourse.at(x, z) && !campus.buildings.some(b => inPoly(x, z, b.poly))) lamps.push(mat4(x, heightAt(x, z), z, Math.atan2(nx * side, nz * side) + Math.PI / 2))
        next += 30; side = -side
      }
      run += L
    }
  }
  // bronze posts with a hooded lantern, as along the gate road
  const lamp = new Mesher(), bronze: RGB = [0.36, 0.2, 0.11]
  lamp.drum(0, 0, 0, 0.7, 0.16, 0.11, 8, bronze); lamp.drum(0, 0, 0.7, 4.1, 0.075, 0.06, 8, bronze); lamp.drum(0, 0, 4.1, 4.25, 0.2, 0.24, 8, bronze)
  lamp.drum(0, 0, 4.25, 4.65, 0.15, 0.17, 8, [1.5, 1.45, 1.3]); lamp.drum(0, 0, 4.65, 4.9, 0.42, 0.08, 10, bronze)
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 })
  group.add(instanced(lamp.geometry(), steel, lamps))

  const fence = new Mesher(), posts: THREE.Matrix4[] = [], bound = campus.bound
  for (let i = 0; i < bound.length; i++) {
    const a = bound[i], b = bound[(i + 1) % bound.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 2.5)
    for (let k = 0; k < n; k++) {
      const p = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q = p(k / n), r = p((k + 1) / n), m: Pt = [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2]
      const open = campus.roads.some(rd => rd.pts.some((c, j) => { const e = rd.pts[j + 1]; if (!e) return false; const dx = e[0] - c[0], dz = e[1] - c[1], t = Math.max(0, Math.min(1, ((m[0] - c[0]) * dx + (m[1] - c[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(m[0] - c[0] - dx * t, m[1] - c[1] - dz * t) < rd.w / 2 + 1.2 }))
      if (open || Math.hypot(m[0] - campus.gate[0], m[1] - campus.gate[1]) < 62) continue
      const y0 = heightAt(...q), y1 = heightAt(...r)
      posts.push(mat4(q[0], y0, q[1]))
      fence.quad([[q[0], y0 + 0.05, q[1]], [r[0], y1 + 0.05, r[1]], [r[0], y1 + 1.75, r[1]], [q[0], y0 + 1.75, q[1]]], [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L], [[0, 0], [12, 0], [12, 9], [0, 9]], [1, 1, 1])
    }
  }
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')!
  g.fillStyle = '#2f5d46'; g.fillRect(0, 0, 3, 32); g.fillRect(0, 0, 32, 3)
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace
  group.add(new THREE.Mesh(fence.geometry(), new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, roughness: 0.6, depthWrite: false })))
  const post = new Mesher(); post.box(0, -0.2, 0, 0.07, 2.05, 0.07, 0, [0.16, 0.34, 0.25])
  group.add(instanced(post.geometry(), steel, posts, false))

  const fl = new Mesher()
  for (const [px, pz] of [[-25.6, 96.6], [-24.3, 98.8], [-23, 101]]) { const y = heightAt(px, pz); fl.box(px, y, pz, 0.12, 9.5, 0.12, 0, [0.8, 0.81, 0.82]); fl.box(px, y - 0.2, pz, 0.9, 0.4, 0.9, 0, [0.6, 0.6, 0.58]) }
  const flags = new THREE.Mesh(fl.geometry(), steel); flags.castShadow = flags.receiveShadow = true
  group.add(flags)

  const cl: THREE.Matrix4[] = [], shrub = new THREE.IcosahedronGeometry(0.75, quality.tier === 'high' ? 2 : 1), sp = shrub.attributes.position
  for (let i = 0; i < sp.count; i++) { const k = 0.84 + 0.22 * Math.sin(sp.getX(i) * 9 + sp.getY(i) * 7) * Math.cos(sp.getZ(i) * 8); sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k * 0.78, sp.getZ(i) * k) }
  const sn = shrub.attributes.normal, up = new THREE.Vector3()
  for (let i = 0; i < sp.count; i++) { up.set(sp.getX(i), sp.getY(i) + 0.25, sp.getZ(i)).normalize(); sn.setXYZ(i, up.x, up.y, up.z) }
  // a low hedge where the fence stops, so that the edge of the grounds can be seen beside the gate
  campus.bound.forEach((a, i) => {
    const b = campus.bound[(i + 1) % campus.bound.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.05)
    for (let k = 0; k < n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n
      if (Math.hypot(x - campus.gate[0], z - campus.gate[1]) < 62 && !campus.roads.some(r => r.pts.some((c, j) => r.pts[j + 1] && edgeDist(x, z, [c, r.pts[j + 1]]) < r.w / 2 + 1))) if (!onCourse.at(x, z)) cl.push(mat4(x, heightAt(x, z) + 0.3, z, k * 1.7, 0.8 + (k % 3) * 0.05))
    }
  })
  // clipped beds in front of R1
  for (const [a, b] of [[[-21.5, 109.6], [4.5, 96]], [[-22.4, 57.5], [-18, 71.5]]] as [Pt, Pt][]) {
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.05)
    for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n; if (!onCourse.at(x, z)) cl.push(mat4(x, heightAt(x, z) + 0.3, z, i * 2.1, 0.8 + (i % 3) * 0.06)) }
  }
  const { o, u } = campus.yard, onDrive = (x: number, z: number) => { const s = (x - o[0]) * u[0] + (z - o[1]) * u[1], t = (x - o[0]) * u[1] - (z - o[1]) * u[0]; return s > -46 && s < 0 && t > -9 && t < -0.5 }
  for (const r of campus.roads) if (r.kind === 'main') for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], L = Math.hypot(bx - ax, bz - az)
    if ((i * 7) % 5 > 1) continue
    for (let s = 0; s < L; s += 1.15) {
      const nx = -(bz - az) / L, nz = (bx - ax) / L, x = ax + ((bx - ax) * s) / L + nx * (r.w / 2 + 2.6), z = az + ((bz - az) * s) / L + nz * (r.w / 2 + 2.6)
      const clear = Math.hypot(x - campus.gate[0], z - campus.gate[1]) > 62 && !onDrive(x, z) && !campus.buildings.some(b => inPoly(x, z, b.poly) || (b.door && Math.hypot(b.door[0] - x, b.door[1] - z) < 9)) && !campus.roads.some(o => o !== r && o.pts.some(p => Math.hypot(p[0] - x, p[1] - z) < o.w / 2 + 2.5))
      if (clear && !onCourse.at(x, z)) cl.push(mat4(x, heightAt(x, z) + 0.35, z, s * 3 + i, 0.85 + ((s * 13) % 5) / 18))
    }
  }
  group.add(instanced(shrub, new THREE.MeshStandardMaterial({ map: tex('forest_c', 0.7), color: 0x7fae52, roughness: 1 }), cl))
  return group
}

/** The stream with its bridge under the L road, outdoor stairs, and the solar roofs over the car park. */
const outdoors = (tex: Textures) => {
  const group = new THREE.Group(), conc = new Mesher(), steel = new Mesher(), cells = new Mesher(), water = new Mesher()
  const line = campus.stream.flatMap((a, i): Pt[] => { const b = campus.stream[i + 1]; return b ? Array.from({ length: 12 }, (_, k): Pt => [a[0] + ((b[0] - a[0]) * k) / 12, a[1] + ((b[1] - a[1]) * k) / 12]) : [a] })
  const strips = [...campus.roads, ...campus.city], covered = ([x, z]: Pt) => strips.some(r => r.pts.some((c, j) => { const e = r.pts[j + 1]; return e && edgeDist(x, z, [c, e]) < r.w / 2 + 2 }))
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], at = (p: Pt, k: number, s: number): V3 => {
      const q = line[Math.max(0, k - 1)], r = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(r[0] - q[0], r[1] - q[1])
      return [p[0] - ((r[1] - q[1]) / l) * s, heightAt(...p) + 0.22, p[1] + ((r[0] - q[0]) / l) * s]
    }
    if (!covered(a) && !covered(b)) water.quad([at(a, i - 1, -2), at(b, i, -2), at(b, i, 2), at(a, i - 1, 2)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1])
  }
  // parapets where the L road crosses
  for (const [x, z] of BRIDGE) {
    const y = heightAt(x, z)
    conc.box(x, y - 2.4, z, 10, 3.3, 0.5, Math.atan2(-0.796, 0.605), CONC); steel.box(x, y + 0.9, z, 10, 0.1, 0.12, Math.atan2(-0.796, 0.605), [0.6, 0.62, 0.64])
  }
  const steps = (a: Pt, b: Pt, w: number) => {
    const y0 = heightAt(...a), y1 = heightAt(...b), n = Math.max(2, Math.round((y1 - y0) / 0.16)), L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0])
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; conc.box(a[0] + (b[0] - a[0]) * t, y0 + ((y1 - y0) * i) / n - 0.5, a[1] + (b[1] - a[1]) * t, L / n + 0.03, (y1 - y0) / n + 0.5, w, yaw, i % 2 ? [0.66, 0.65, 0.62] : [0.72, 0.71, 0.68]) }
    for (const s of [-1, 1]) { const nx = (-(b[1] - a[1]) / L) * s * (w / 2 + 0.2), nz = ((b[0] - a[0]) / L) * s * (w / 2 + 0.2); for (let i = 0; i <= 4; i++) { const t = i / 4, x = a[0] + (b[0] - a[0]) * t + nx, z = a[1] + (b[1] - a[1]) * t + nz; steel.box(x, y0 + (y1 - y0) * t, z, 0.07, 1, 0.07, yaw, [0.7, 0.71, 0.73]) } }
  }
  steps([-106, 113.5], [-103.4, 125.2], 5); steps([-17.6, 112.4], [-12, 119.4], 3)
  for (const row of SOLAR) {
    const [ax, az, bx, bz, w] = row, L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, yaw = Math.atan2(-dz, dx), y = Math.max(heightAt(ax, az), heightAt(bx, bz)) + 3
    const P = (s: number, o: number, h: number): V3 => [ax + dx * s - dz * o, y + h, az + dz * s + dx * o]
    cells.quad([P(0, -w / 2, 0.9), P(L, -w / 2, 0.9), P(L, w / 2, 0), P(0, w / 2, 0)], [0, 1, 0], [[0, 0], [L, 0], [L, w], [0, w]], [1, 1, 1])
    steel.box(...P(L / 2, 0, 0.1), L, 0.22, 0.3, yaw, [0.72, 0.74, 0.76])
    for (const [x, z] of columns(row)) { const g = heightAt(x, z); steel.box(x, g, z, 0.26, y + 0.3 - g, 0.26, yaw, [0.72, 0.74, 0.76]) }
  }
  // R2 plaza: a shallow pool and rows of stone seats
  const pool: Pt = [-93, 121.5], tilt = SEAT_YAW, py = heightAt(...pool)
  conc.box(pool[0], py - 0.4, pool[1], 13.6, 0.52, 4.6, tilt, [0.62, 0.6, 0.56]); water.flat([[-6.4, -1.9], [6.4, -1.9], [6.4, 1.9], [-6.4, 1.9]].map(([a, b]): Pt => [pool[0] + a * Math.cos(tilt) + b * Math.sin(tilt), pool[1] - a * Math.sin(tilt) + b * Math.cos(tilt)]), py + 0.14, [1, 1, 1])
  for (const [x, z] of SEATS) conc.box(x, heightAt(x, z) - 0.1, z, 4.4, 0.55, 0.6, SEAT_YAW, [0.74, 0.73, 0.7])
  const add = (m: Mesher, mat: THREE.Material, shadow = true) => { const x = new THREE.Mesh(m.geometry(), mat); x.castShadow = shadow; x.receiveShadow = true; group.add(x) }
  add(conc, new THREE.MeshStandardMaterial({ map: tex('render_c', 3), vertexColors: true, roughness: 0.9 }))
  add(steel, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }))
  add(cells, new THREE.MeshStandardMaterial({ color: 0x0b1a33, map: solarCells(), roughness: 0.2, metalness: 0.4, side: THREE.DoubleSide }))
  add(water, new THREE.MeshStandardMaterial({ color: 0x2c3a33, roughness: 0.08, metalness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }), false)
  return group
}

export const props = (tex: Textures) => {
  const group = new THREE.Group()
  group.add(...cars(), gate(tex), outdoors(tex), testBed(tex), street(tex))
  return { group, piers: posts() }
}
