import * as THREE from 'three'
import { campus, edgeDist, heightAt, inPoly, type Pt } from '../shared/campus'
import { solarCells } from './buildings'
import { gate } from './gate'
import { smooth, type Textures } from './ground'
import { Mesher, type RGB, type V3 } from './mesher'
import { quality } from './quality'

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
  const out = [instanced(body, paint, ms), instanced(roof, paint, ms), instanced(cabin, new THREE.MeshStandardMaterial({ color: 0x39454d, roughness: 0.05, metalness: 0.85, envMapIntensity: 1.4 }), ms), instanced(wheels.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), ms, false)]
  campus.cars.forEach((c, i) => { out[0].setColorAt(i, colors[c[3]]); out[1].setColorAt(i, colors[c[3]]) })
  return out
}

const BEAM: RGB = [0.14, 0.2, 0.42], CONC: RGB = [0.68, 0.67, 0.64]

/** One standing stretch of the elevated maglev test line; the south side of the old loop has been taken down. */
const stretch = (track: Pt[], conc: Mesher, rail: Mesher, piers: Pt[]) => {
  const line = smooth(track, 3), path = new THREE.CurvePath<THREE.Vector3>()
  const ys = line.map(p => heightAt(...p))
  const level = ys.map((_, i) => { let n = 0, s = 0; for (let k = -18; k <= 18; k++) { const y = ys[i + k]; if (y !== undefined) { s += y; n++ } } return s / n + 6.1 })
  const pts = line.map((p, i) => new THREE.Vector3(p[0], level[i], p[1]))
  for (let i = 1; i < pts.length; i++) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]))
  let run = 0, nextPier = 6
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = a.distanceTo(b), f = (p: THREE.Vector3, j: number) => { const q = pts[Math.max(0, j - 1)], r = pts[Math.min(pts.length - 1, j + 1)], l = Math.hypot(r.x - q.x, r.z - q.z); const nx = -(r.z - q.z) / l, nz = (r.x - q.x) / l; return (o: number, y: number): V3 => [p.x + nx * o, p.y + y, p.z + nz * o] }
    const A = f(a, i - 1), B = f(b, i), n = A(1, 0), side: V3 = [n[0] - a.x, 0, n[2] - a.z], neg: V3 = [-side[0], 0, -side[2]], uv: [number, number][] = [[run, 0], [run + L, 0], [run + L, 1.5], [run, 1.5]]
    conc.quad([A(0.75, -1.5), B(0.75, -1.5), B(0.75, 0), A(0.75, 0)], side, uv, CONC); conc.quad([A(-0.75, -1.5), B(-0.75, -1.5), B(-0.75, 0), A(-0.75, 0)], neg, uv, CONC)
    conc.quad([A(-0.75, -1.5), B(-0.75, -1.5), B(0.75, -1.5), A(0.75, -1.5)], [0, -1, 0], uv, [0.5, 0.5, 0.48]); conc.quad([A(-0.75, 0), B(-0.75, 0), B(0.75, 0), A(0.75, 0)], [0, 1, 0], uv, CONC)
    for (const o of [-1, 1]) {
      rail.quad([A(o * 1.25, -0.28), B(o * 1.25, -0.28), B(o * 1.25, 0.3), A(o * 1.25, 0.3)], o > 0 ? side : neg, uv, BEAM); rail.quad([A(o * 0.75, 0.3), B(o * 0.75, 0.3), B(o * 1.25, 0.3), A(o * 1.25, 0.3)], [0, 1, 0], uv, [0.5, 0.52, 0.55])
      rail.quad([A(o * 0.75, 0), B(o * 0.75, 0), B(o * 0.75, 0.3), A(o * 0.75, 0.3)], o > 0 ? neg : side, uv, BEAM); rail.quad([A(o * 0.75, -0.28), B(o * 0.75, -0.28), B(o * 1.25, -0.28), A(o * 1.25, -0.28)], [0, -1, 0], uv, [0.2, 0.22, 0.3])
    }
    while (nextPier < run + L) {
      const p = a.clone().lerp(b, (nextPier - run) / L)
      // no pier in a doorway
      if (campus.buildings.some(o => o.door && Math.hypot(o.door[0] - p.x, o.door[1] - p.z) < 8)) { nextPier += 2; continue }
      const g = heightAt(p.x, p.z), yaw = Math.atan2(-(b.z - a.z), b.x - a.x)
      if (!campus.buildings.some(bd => inPoly(p.x, p.z, bd.poly))) {
        piers.push([p.x, p.z])
        const top = p.y - 1.5
        conc.box(p.x, top - 0.7, p.z, 1.5, 0.7, 2.1, yaw, CONC)
        for (let k = 0; k < 12; k++) {
          const t0 = (k / 12) * Math.PI * 2, t1 = ((k + 1) / 12) * Math.PI * 2, c = (t: number, y: number, r: number): V3 => [p.x + Math.cos(t) * r, y, p.z + Math.sin(t) * r]
          conc.quad([c(t0, g - 1, 0.55), c(t1, g - 1, 0.55), c(t1, top - 0.6, 0.6), c(t0, top - 0.6, 0.6)], [Math.cos(t0), 0, Math.sin(t0)], [[k * 0.3, 0], [k * 0.3 + 0.3, 0], [k * 0.3 + 0.3, 5], [k * 0.3, 5]], CONC)
        }
      }
      nextPier += 21
    }
    run += L
  }
  return { path, pts }
}

const maglev = (tex: Textures) => {
  const conc = new Mesher(), rail = new Mesher(), piers: Pt[] = []
  const [{ path, pts }] = campus.tracks.map(t => stretch(t, conc, rail, piers))
  const group = new THREE.Group()
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; group.add(x) }
  add(conc.geometry(), new THREE.MeshStandardMaterial({ map: tex('render_c', 5), vertexColors: true, roughness: 0.9 }))
  add(rail.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 }))

  const [s0, s1] = campus.station, sx = (s0[0] + s1[0]) / 2, sz = (s0[1] + s1[1]) / 2, yaw = Math.atan2(-(s1[1] - s0[1]), s1[0] - s0[0]), len = Math.hypot(s1[0] - s0[0], s1[1] - s0[1])
  let deck = 0, bd = Infinity
  for (const p of pts) { const d = Math.hypot(p.x - sx, p.z - sz); if (d < bd) { bd = d; deck = p.y } }
  const st = new Mesher(), gl = new Mesher(), cs = Math.cos(yaw), sn = Math.sin(yaw), P = (lx: number, y: number, lz: number): V3 => [sx + lx * cs + lz * sn, y, sz - lx * sn + lz * cs]
  const D = (ly: number, lz: number): V3 => { const l = Math.hypot(ly, lz) || 1; return [(lz * sn) / l, ly / l, (lz * cs) / l] }
  const steel: RGB = [0.1, 0.34, 0.27]
  for (const o of [-4, 4]) st.box(...P(0, deck - 0.5, o), len, 0.4, 4.2, yaw, [0.6, 0.6, 0.58])
  for (let k = 0; k < 9; k++) {
    const x = -len / 2 + (len * k) / 8
    for (const o of [-6, 6]) { const q = P(x, 0, o), g = heightAt(q[0], q[2]); st.box(q[0], g - 0.5, q[2], 0.28, deck + 2.3 - g + 0.5, 0.28, yaw, steel) }
    for (let a = 0; a < 14; a++) {
      const t0 = (a / 14) * Math.PI, t1 = ((a + 1) / 14) * Math.PI, y0 = deck + 2.2 + Math.sin(t0) * 4.4, z0 = Math.cos(t0) * 6, y1 = deck + 2.2 + Math.sin(t1) * 4.4, z1 = Math.cos(t1) * 6
      st.quad([P(x - 0.1, y0, z0), P(x + 0.1, y0, z0), P(x + 0.1, y1, z1), P(x - 0.1, y1, z1)], D(Math.sin(t0) , Math.cos(t0)), [[0, 0], [1, 0], [1, 1], [0, 1]], steel)
      if (k < 8) gl.quad([P(x, y0, z0), P(x + len / 8, y0, z0), P(x + len / 8, y1, z1), P(x, y1, z1)], D(Math.sin(t0), Math.cos(t0)), [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1])
    }
  }
  for (const o of [-6, 6]) { gl.quad([P(-len / 2, deck, o), P(len / 2, deck, o), P(len / 2, deck + 2.2, o), P(-len / 2, deck + 2.2, o)], D(0, o), [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1]); st.box(...P(0, deck + 1, o), len, 0.1, 0.12, yaw, steel) }
  add(st.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }))
  const vault = new THREE.Mesh(gl.geometry(), new THREE.MeshStandardMaterial({ color: 0x0f7a5a, transparent: true, opacity: 0.42, roughness: 0.08, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false }))
  group.add(vault)

  const train = new THREE.Group(), side = (w: number, col: number, r: number, m: number) => new THREE.MeshPhysicalMaterial({ color: col, roughness: r, metalness: m, clearcoat: w })
  const shell = (len2: number, nose: boolean) => {
    const s = new THREE.Shape([[-1.35, 0.35], [1.35, 0.35], [1.42, 1.4], [1.28, 3.0], [0.95, 3.4], [-0.95, 3.4], [-1.28, 3.0], [-1.42, 1.4]].map(([a, b]) => new THREE.Vector2(a, b)))
    const g = new THREE.ExtrudeGeometry(s, { depth: len2, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }), p = g.attributes.position
    if (nose) for (let i = 0; i < p.count; i++) if (p.getZ(i) > len2 - 0.2) p.setZ(i, p.getZ(i) - Math.max(0, p.getY(i) - 1.2) * 0.62)
    g.computeVertexNormals()
    return g
  }
  for (const dir of [1, -1]) {
    const car = new THREE.Group()
    const bodyM = new THREE.Mesh(shell(10.5, true), side(1, 0xe2a91c, 0.35, 0.1)); bodyM.castShadow = true
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.75, 10.4), side(0.4, 0x23262b, 0.6, 0.3)); skirt.position.set(0, 0.05, 5.3)
    const glass = new THREE.MeshStandardMaterial({ color: 0x0c1216, roughness: 0.06, metalness: 0.6, envMapIntensity: 1.5 })
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.86, 1.0, 8.4), glass); band.position.set(0, 2.05, 4.9)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.5, 9.6), side(1, 0xf3f3f0, 0.35, 0.1)); stripe.position.set(0, 1.02, 5)
    const wind = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.35), glass); wind.position.set(0, 2.1, 10.12); wind.rotation.x = -0.56
    car.add(bodyM, skirt, band, stripe, wind)
    car.rotation.y = dir > 0 ? 0 : Math.PI
    car.position.z = dir > 0 ? 0.15 : -0.15
    train.add(car)
  }
  group.add(train)
  const total = path.getLength()
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  const move = (t: number) => {
    const span = total - 60, leg = span / 11, cyc = (t % (2 * leg)) / leg, k = cyc < 1 ? cyc : 2 - cyc, d = 30 + (0.5 - 0.5 * Math.cos(Math.PI * k)) * span
    path.getPointAt(Math.max(0, d - 6) / total, a); path.getPointAt(Math.min(total, d + 6) / total, b)
    train.position.copy(a).add(b).multiplyScalar(0.5); train.position.y += 0.35
    train.lookAt(b.x, b.y + 0.35, b.z)
  }
  return { group, move, piers }
}

const street = (tex: Textures) => {
  const group = new THREE.Group(), lamps: THREE.Matrix4[] = []
  for (const r of campus.roads) if (r.kind === 'main') {
    let run = 0, next = 8, side = 1
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], L = Math.hypot(bx - ax, bz - az)
      while (next < run + L) {
        const t = (next - run) / L, nx = -(bz - az) / L, nz = (bx - ax) / L, x = ax + (bx - ax) * t + nx * side * (r.w / 2 + 0.9), z = az + (bz - az) * t + nz * side * (r.w / 2 + 0.9)
        if (!campus.buildings.some(b => inPoly(x, z, b.poly))) lamps.push(mat4(x, heightAt(x, z), z, Math.atan2(nx * side, nz * side) + Math.PI / 2))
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
  // clipped beds in front of R1
  for (const [a, b] of [[[-21.5, 109.6], [4.5, 96]], [[-22.4, 57.5], [-18, 71.5]]] as [Pt, Pt][]) {
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.05)
    for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n; cl.push(mat4(x, heightAt(x, z) + 0.3, z, i * 2.1, 0.8 + (i % 3) * 0.06)) }
  }
  for (const r of campus.roads) if (r.kind === 'main') for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], L = Math.hypot(bx - ax, bz - az)
    if ((i * 7) % 5 > 1) continue
    for (let s = 0; s < L; s += 1.15) {
      const nx = -(bz - az) / L, nz = (bx - ax) / L, x = ax + ((bx - ax) * s) / L + nx * (r.w / 2 + 2.6), z = az + ((bz - az) * s) / L + nz * (r.w / 2 + 2.6)
      const clear = Math.hypot(x - campus.gate[0], z - campus.gate[1]) > 62 && !campus.buildings.some(b => inPoly(x, z, b.poly) || (b.door && Math.hypot(b.door[0] - x, b.door[1] - z) < 9)) && !campus.roads.some(o => o !== r && o.pts.some(p => Math.hypot(p[0] - x, p[1] - z) < o.w / 2 + 2.5))
      if (clear) cl.push(mat4(x, heightAt(x, z) + 0.35, z, s * 3 + i, 0.85 + ((s * 13) % 5) / 18))
    }
  }
  group.add(instanced(shrub, new THREE.MeshStandardMaterial({ map: tex('forest_c', 0.7), color: 0x7fae52, roughness: 1 }), cl))
  return group
}

/** The stream with its bridge under the L road, outdoor stairs, and the solar roofs over the car park. */
const outdoors = (tex: Textures) => {
  const group = new THREE.Group(), conc = new Mesher(), steel = new Mesher(), cells = new Mesher(), water = new Mesher(), posts: Pt[] = []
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
  for (const s of [-1, 1]) {
    const x = -148 + s * 0.796 * 6.6, z = 53.2 - s * 0.605 * 6.6, y = heightAt(x, z)
    conc.box(x, y - 2.4, z, 10, 3.3, 0.5, Math.atan2(-0.796, 0.605), CONC); steel.box(x, y + 0.9, z, 10, 0.1, 0.12, Math.atan2(-0.796, 0.605), [0.6, 0.62, 0.64])
    for (let k = -5; k <= 5; k++) posts.push([x + 0.605 * k, z + 0.796 * k])
  }
  const steps = (a: Pt, b: Pt, w: number) => {
    const y0 = heightAt(...a), y1 = heightAt(...b), n = Math.max(2, Math.round((y1 - y0) / 0.16)), L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0])
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; conc.box(a[0] + (b[0] - a[0]) * t, y0 + ((y1 - y0) * i) / n - 0.5, a[1] + (b[1] - a[1]) * t, L / n + 0.03, (y1 - y0) / n + 0.5, w, yaw, i % 2 ? [0.66, 0.65, 0.62] : [0.72, 0.71, 0.68]) }
    for (const s of [-1, 1]) { const nx = (-(b[1] - a[1]) / L) * s * (w / 2 + 0.2), nz = ((b[0] - a[0]) / L) * s * (w / 2 + 0.2); for (let i = 0; i <= 4; i++) { const t = i / 4, x = a[0] + (b[0] - a[0]) * t + nx, z = a[1] + (b[1] - a[1]) * t + nz; steel.box(x, y0 + (y1 - y0) * t, z, 0.07, 1, 0.07, yaw, [0.7, 0.71, 0.73]) } }
  }
  steps([-106, 113.5], [-103.4, 125.2], 5); steps([-17.6, 112.4], [-12, 119.4], 3)
  for (const [ax, az, bx, bz, w] of [[-117.5, 65.5, -78.5, 34.5, 7], [-101, 74.5, -56, 40, 12]]) {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, yaw = Math.atan2(-dz, dx), y = Math.max(heightAt(ax, az), heightAt(bx, bz)) + 3
    const P = (s: number, o: number, h: number): V3 => [ax + dx * s - dz * o, y + h, az + dz * s + dx * o]
    cells.quad([P(0, -w / 2, 0.9), P(L, -w / 2, 0.9), P(L, w / 2, 0), P(0, w / 2, 0)], [0, 1, 0], [[0, 0], [L, 0], [L, w], [0, w]], [1, 1, 1])
    steel.box(...P(L / 2, 0, 0.1), L, 0.22, 0.3, yaw, [0.72, 0.74, 0.76])
    for (let s = 2.5; s < L; s += 7.4) { const q = P(s, 0, 0), g = heightAt(q[0], q[2]); steel.box(q[0], g, q[2], 0.26, y + 0.3 - g, 0.26, yaw, [0.72, 0.74, 0.76]); posts.push([q[0], q[2]]) }
  }
  // R2 plaza: a shallow pool and rows of stone seats
  const pool: Pt = [-93, 121.5], tilt = 0.46, py = heightAt(...pool)
  conc.box(pool[0], py - 0.4, pool[1], 13.6, 0.52, 4.6, tilt, [0.62, 0.6, 0.56]); water.flat([[-6.4, -1.9], [6.4, -1.9], [6.4, 1.9], [-6.4, 1.9]].map(([a, b]): Pt => [pool[0] + a * Math.cos(tilt) + b * Math.sin(tilt), pool[1] - a * Math.sin(tilt) + b * Math.cos(tilt)]), py + 0.14, [1, 1, 1])
  for (let k = 0; k < 4; k++) { const x = -76 + k * 2.6, z = 116.5 + k * 4.6; conc.box(x, heightAt(x, z) - 0.1, z, 4.4, 0.55, 0.6, tilt, [0.74, 0.73, 0.7]); for (const o of [-1.7, 0, 1.7]) posts.push([x + o * Math.cos(tilt), z - o * Math.sin(tilt)]) }
  const add = (m: Mesher, mat: THREE.Material, shadow = true) => { const x = new THREE.Mesh(m.geometry(), mat); x.castShadow = shadow; x.receiveShadow = true; group.add(x) }
  add(conc, new THREE.MeshStandardMaterial({ map: tex('render_c', 3), vertexColors: true, roughness: 0.9 }))
  add(steel, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }))
  add(cells, new THREE.MeshStandardMaterial({ color: 0x0b1a33, map: solarCells(), roughness: 0.2, metalness: 0.4, side: THREE.DoubleSide }))
  add(water, new THREE.MeshStandardMaterial({ color: 0x2c3a33, roughness: 0.08, metalness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }), false)
  return { group, posts }
}

export const props = (tex: Textures) => {
  const group = new THREE.Group(), m = maglev(tex), g = gate(tex), o = outdoors(tex)
  group.add(...cars(), m.group, g.group, o.group, street(tex))
  return { group, move: m.move, piers: [...m.piers, ...g.posts, ...o.posts] }
}
