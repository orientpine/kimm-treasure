import * as THREE from 'three'
import { campus, heightAt, inPoly, type Pt } from '../shared/campus'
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

/** The elevated urban-maglev test line that loops round the L buildings. */
const maglev = (tex: Textures) => {
  const line = smooth(campus.track, 3), path = new THREE.CurvePath<THREE.Vector3>()
  const ys = line.map(p => heightAt(...p))
  const level = ys.map((_, i) => { let n = 0, s = 0; for (let k = -18; k <= 18; k++) { const y = ys[i + k]; if (y !== undefined) { s += y; n++ } } return s / n + 6.1 })
  const pts = line.map((p, i) => new THREE.Vector3(p[0], level[i], p[1]))
  for (let i = 1; i < pts.length; i++) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]))
  const conc = new Mesher(), rail = new Mesher()
  let run = 0, nextPier = 6
  const piers: Pt[] = []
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
      const p = a.clone().lerp(b, (nextPier - run) / L), g = heightAt(p.x, p.z), yaw = Math.atan2(-(b.z - a.z), b.x - a.x)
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
  const lamp = new Mesher()
  lamp.box(0, 0, 0, 0.16, 6.4, 0.16, 0, [0.3, 0.32, 0.34]); lamp.box(0, 0, 0, 0.4, 0.5, 0.4, 0, [0.28, 0.3, 0.32]); lamp.box(0.75, 6.3, 0, 1.6, 0.09, 0.1, 0, [0.3, 0.32, 0.34]); lamp.box(1.4, 6.2, 0, 0.7, 0.1, 0.28, 0, [0.85, 0.86, 0.84])
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 })
  group.add(instanced(lamp.geometry(), steel, lamps))

  const fence = new Mesher(), posts: THREE.Matrix4[] = [], bound = campus.bound
  for (let i = 0; i < bound.length; i++) {
    const a = bound[i], b = bound[(i + 1) % bound.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 2.5)
    for (let k = 0; k < n; k++) {
      const p = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q = p(k / n), r = p((k + 1) / n), m: Pt = [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2]
      const open = campus.roads.some(rd => rd.pts.some((c, j) => { const e = rd.pts[j + 1]; if (!e) return false; const dx = e[0] - c[0], dz = e[1] - c[1], t = Math.max(0, Math.min(1, ((m[0] - c[0]) * dx + (m[1] - c[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(m[0] - c[0] - dx * t, m[1] - c[1] - dz * t) < rd.w / 2 + 1.2 }))
      if (open) continue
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

  const [gx, gz] = campus.gate, sx = gx + 3, sz = gz + 9.5, sy = heightAt(sx, sz), stone = new Mesher()
  stone.box(sx, sy - 0.5, sz, 7.4, 0.9, 1.6, 0.35, [0.45, 0.44, 0.42]); stone.box(sx, sy + 0.4, sz, 6.6, 1.9, 0.75, 0.35, [1.25, 1.18, 1.05])
  const rock = new THREE.Mesh(stone.geometry(), new THREE.MeshStandardMaterial({ map: tex('render_c', 3), normalMap: tex('render_n', 1.2, false), vertexColors: true, roughness: 0.9 }))
  rock.castShadow = rock.receiveShadow = true
  group.add(rock)
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256
  const x2 = cv.getContext('2d')!; x2.textAlign = 'center'; x2.fillStyle = '#33302a'
  x2.font = '700 118px "Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif'; x2.fillText('한국기계연구원', 512, 128, 960)
  x2.font = '600 42px Arial'; x2.fillText('KOREA INSTITUTE OF MACHINERY & MATERIALS', 512, 208, 940)
  const tt = new THREE.CanvasTexture(cv); tt.colorSpace = THREE.SRGBColorSpace; tt.anisotropy = 8
  for (const s of [1, -1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.55), new THREE.MeshStandardMaterial({ map: tt, transparent: true, roughness: 0.8 }))
    face.position.set(sx + Math.sin(0.35) * 0.39 * s, sy + 1.35, sz + Math.cos(0.35) * 0.39 * s); face.rotation.y = 0.35 + (s < 0 ? Math.PI : 0)
    group.add(face)
  }

  const fl = new Mesher(), isle: Pt = [(668 - campus.px[0]) * campus.px[2], (1224 - campus.px[1]) * campus.px[2]]
  for (let k = 0; k < 3; k++) { const px = isle[0] + 1 + k * 0.4, pz = isle[1] - 5 + k * 3.2, y = heightAt(px, pz); fl.box(px, y, pz, 0.12, 9.5, 0.12, 0, [0.8, 0.81, 0.82]); fl.box(px, y - 0.2, pz, 1, 0.5, 1, 0, [0.6, 0.6, 0.58]) }
  const iy = heightAt(...isle)
  for (let k = 0; k < 3; k++) fl.box(isle[0] - 4.2 + k * 0.6, iy - 0.2, isle[1], 0.6, 0.45 + k * 0.28, 9 - k * 1.2, 0, k === 1 ? [0.08, 0.16, 0.42] : [0.62, 0.07, 0.09])
  const flags = new THREE.Mesh(fl.geometry(), steel); flags.castShadow = flags.receiveShadow = true
  group.add(flags)

  const cl: THREE.Matrix4[] = [], shrub = new THREE.IcosahedronGeometry(0.75, quality.tier === 'high' ? 2 : 1), sp = shrub.attributes.position
  for (let i = 0; i < sp.count; i++) { const k = 0.84 + 0.22 * Math.sin(sp.getX(i) * 9 + sp.getY(i) * 7) * Math.cos(sp.getZ(i) * 8); sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k * 0.78, sp.getZ(i) * k) }
  const sn = shrub.attributes.normal, up = new THREE.Vector3()
  for (let i = 0; i < sp.count; i++) { up.set(sp.getX(i), sp.getY(i) + 0.25, sp.getZ(i)).normalize(); sn.setXYZ(i, up.x, up.y, up.z) }
  for (const r of campus.roads) if (r.kind === 'main') for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], L = Math.hypot(bx - ax, bz - az)
    if ((i * 7) % 5 > 1) continue
    for (let s = 0; s < L; s += 1.15) {
      const nx = -(bz - az) / L, nz = (bx - ax) / L, x = ax + ((bx - ax) * s) / L + nx * (r.w / 2 + 2.6), z = az + ((bz - az) * s) / L + nz * (r.w / 2 + 2.6)
      const clear = !campus.buildings.some(b => inPoly(x, z, b.poly) || (b.door && Math.hypot(b.door[0] - x, b.door[1] - z) < 9)) && !campus.roads.some(o => o !== r && o.pts.some(p => Math.hypot(p[0] - x, p[1] - z) < o.w / 2 + 2.5))
      if (clear) cl.push(mat4(x, heightAt(x, z) + 0.35, z, s * 3 + i, 0.85 + ((s * 13) % 5) / 18))
    }
  }
  group.add(instanced(shrub, new THREE.MeshStandardMaterial({ map: tex('forest_c', 0.7), color: 0x7fae52, roughness: 1 }), cl))
  return group
}

export const props = (tex: Textures) => {
  const group = new THREE.Group(), m = maglev(tex), s = street(tex)
  group.add(...cars(), m.group, s)
  return { group, move: m.move, piers: m.piers }
}
