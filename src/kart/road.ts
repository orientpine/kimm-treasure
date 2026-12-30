import * as THREE from 'three'
import { heightAt } from '../../shared/campus'
import type { Slice, Track } from '../../shared/tracks'
import { FONT } from '../gate'
import type { Textures } from '../ground'
import { Mesher, type RGB, type V3 } from '../mesher'

const EARTH: RGB = [1.15, 0.86, 0.56], TAR: RGB = [0.62, 0.64, 0.7], LINE: RGB = [0.9, 0.9, 0.88], RED: RGB = [0.8, 0.07, 0.05], WHITE: RGB = [0.92, 0.92, 0.9], HAZARD: RGB = [1, 0.62, 0.02], INKY: RGB = [0.05, 0.05, 0.06]

/** The racing surface laid over the campus road, with kerbs where it bends, barriers at the very edge and arrows before sharp corners. */
export const road = (t: Track, tex: Textures) => {
  const group = new THREE.Group(), m = new Mesher(), tar = new Mesher(), n = t.line.length
  const at = (i: number, o: number, up = 0): V3 => { const s = t.line[(i + n) % n], x = s.x - s.dz * o, z = s.z + s.dx * o; return [x, t.line[(i + n) % n].y + up, z] }
  const strip = (i: number, a0: number, a1: number, b0: number, b1: number, c: RGB, up?: number) => m.quad([at(i, a0, up), at(i, a1, up), at(i + 1, b1, up), at(i + 1, b0, up)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], c)
  for (let i = 0; i < n; i++) {
    const p = t.line[i], q = t.line[(i + 1) % n], bend = Math.max(...[-3, 0, 3].map(k => Math.abs(t.line[(i + k + n) % n].bend)))
    for (const [u, v] of [[-1, -0.5], [-0.5, 0], [0, 0.5], [0.5, 1]]) { const k = 0.94 + 0.1 * (((i * 7 + u * 4) % 5) / 5); const a = at(i, u * p.w), b = at(i, v * p.w), d = at(i + 1, v * q.w), e = at(i + 1, u * q.w), edge = Math.abs(u + v) > 1 ? 0.82 : 1; tar.quad([a, b, d, e], [0, 1, 0], [a, b, d, e].map(c => [c[0], c[2]]), [...((t.dirt && i >= t.dirt[0] && i < t.dirt[1] ? EARTH : TAR).map(v => v * k * edge) as RGB)]) }
    for (const s of [-1, 1]) {
      const kerb = bend > 0.022, c = kerb ? (i % 2 ? RED : WHITE) : LINE, wide = kerb ? 0.75 : 0.22
      strip(i, s * (p.w - (kerb ? 0.1 : wide)), s * (p.w + (kerb ? wide : 0)), s * (q.w - (kerb ? 0.1 : wide)), s * (q.w + (kerb ? wide : 0)), c, 0.025)
    }
    if (i % 4 < 2 && !(bend > 0.03)) strip(i, -0.09, 0.09, -0.09, 0.09, LINE, 0.02)
  }
  // green verge out to the barriers, then an earth bank down to the land
  const bank = new Mesher(), TURF: RGB = [0.62, 0.78, 0.42], SOIL: RGB = [0.5, 0.45, 0.38]
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const p = t.line[i], q = t.line[(i + 1) % n], lip = (o: Slice) => s * (o.edge + 1.35)
    const [a, b, c, d] = [at(i, s * p.w), at(i, lip(p)), at(i + 1, lip(q)), at(i + 1, s * q.w)]
    bank.quad([a, b, c, d], [0, 1, 0], [a, b, c, d].map(v => [v[0], v[2]]), TURF)
    const foot = (v: V3, o: Slice): V3 => { const drop = Math.max(0.1, v[1] - heightAt(v[0], v[2]) + 0.4); return [v[0] - o.dz * s * drop * 0.35, v[1] - drop, v[2] + o.dx * s * drop * 0.35] }
    bank.quad([b, foot(b, p), foot(c, q), c], [-p.dz * s, 0.4, p.dx * s], [[0, 0], [0, 1], [1, 1], [1, 0]], SOIL)
  }
  // striped jump ramps
  for (const r of t.ramps) {
    const s = t.line[r.at], P = (al: number, l: number, h: number): V3 => [s.x + s.dx * al - s.dz * l, s.y + h + 0.03, s.z + s.dz * al + s.dx * l]
    for (let k = 0; k < 10; k++) { const a = -s.w + (k * s.w) / 5, b = a + s.w / 5, c = k % 2 ? HAZARD : INKY; m.quad([P(0, a, 0), P(0, b, 0), P(r.long, b, r.high), P(r.long, a, r.high)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], c); m.quad([P(r.long, a, 0), P(r.long, b, 0), P(r.long, b, r.high), P(r.long, a, r.high)], [s.dx, 0, s.dz], [[0, 0], [1, 0], [1, 1], [0, 1]], INKY) }
  }
  // chequered start line
  for (let r = 0; r < 3; r++) for (let c = 0; c < 14; c++) {
    const s = t.line[0], w = s.w / 7, o = -s.w + c * w, P = (al: number, l: number): V3 => { const x = s.x + s.dx * al - s.dz * l, z = s.z + s.dz * al + s.dx * l; return [x, s.y + 0.1, z] }
    m.quad([P(r * 0.7, o), P(r * 0.7, o + w), P(r * 0.7 + 0.7, o + w), P(r * 0.7 + 0.7, o)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], (r + c) % 2 ? [0.03, 0.03, 0.03] : WHITE)
  }
  for (const [g, mat] of [[bank, { map: tex('grass_c', 2.6), roughness: 1, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }], [tar, { map: tex('asphalt_c', 4.5), normalMap: tex('asphalt_n', 4.5, false), roughness: 0.9, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }], [m, { roughness: 0.75, polygonOffsetFactor: -9, polygonOffsetUnits: -9 }]] as const) {
    const surface = new THREE.Mesh(g.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, polygonOffset: true, ...mat }))
    surface.receiveShadow = true
    group.add(surface)
  }

  // building-site barriers mark how far a kart can get
  const bars: THREE.Matrix4[] = [], q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1)
  for (let i = 0; i < n; i++) {
    const s = t.line[i], yaw = Math.atan2(-s.dz, s.dx)
    for (const o of [-1, 1]) { const x = s.x - s.dz * o * (s.edge + 0.95), z = s.z + s.dx * o * (s.edge + 0.95); bars.push(new THREE.Matrix4().compose(new THREE.Vector3(x, s.y, z), q.setFromAxisAngle(Y, yaw), one).clone()) }
  }
  const bar = new Mesher()
  bar.box(0, 0, 0, 1.96, 0.62, 0.34, 0, [0.95, 0.38, 0.03]); for (const x of [-0.66, 0, 0.66]) bar.box(x, 0.22, 0, 0.32, 0.2, 0.36, 0, [0.95, 0.95, 0.93])
  const wall = new THREE.InstancedMesh(bar.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), bars.length)
  bars.forEach((b, i) => wall.setMatrixAt(i, b))
  wall.castShadow = wall.receiveShadow = true
  wall.computeBoundingSphere()
  group.add(wall)

  // things close to the edge, so that a straight still feels fast
  const poles: THREE.Matrix4[] = [], tints: THREE.Color[] = [], CLOTH = ['#ffb400', '#0d3f94', '#f4f4f0', '#d8321f'].map(c => new THREE.Color(c))
  for (let i = 2; i < n; i += 5) for (const o of [-1, 1]) {
    const s = t.line[i], x = s.x - s.dz * o * (s.edge + 1.25), z = s.z + s.dx * o * (s.edge + 1.25)
    poles.push(new THREE.Matrix4().compose(new THREE.Vector3(x, s.y, z), q.setFromAxisAngle(Y, Math.atan2(-s.dz, s.dx)), one).clone()); tints.push(CLOTH[((i - 2) / 5) % 4])
  }
  const flag = new Mesher(), stick = new Mesher()
  stick.box(0, 0, 0, 0.07, 2.7, 0.07, 0, [0.85, 0.86, 0.88])
  for (const s of [-1, 1]) flag.quad([[-0.04, 1.25, 0.02 * s], [-0.75, 1.4, 0.02 * s], [-0.75, 2.5, 0.02 * s], [-0.04, 2.66, 0.02 * s]], [0, 0, s], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1])
  for (const [g, tinted] of [[flag, true], [stick, false]] as const) {
    const im = new THREE.InstancedMesh(g.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), poles.length)
    poles.forEach((p, i) => { im.setMatrixAt(i, p); if (tinted) im.setColorAt(i, tints[i]) })
    im.castShadow = tinted; im.computeBoundingSphere(); group.add(im)
  }
  // truss gates over the road; the first one is the finish line
  const truss = new Mesher(), sign = (text: string) => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 96
    const g = c.getContext('2d')!; g.fillStyle = '#0d3f94'; g.fillRect(0, 0, 1024, 96); g.fillStyle = '#fff'; g.font = `900 64px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 50)
    for (let x = 0; x < 1024; x += 48) if (x < 190 || x > 800) { g.fillStyle = (x / 48) % 2 ? '#ffb400' : '#15181d'; g.beginPath(); g.moveTo(x, 96); g.lineTo(x + 30, 0); g.lineTo(x + 78, 0); g.lineTo(x + 48, 96); g.fill() }
    const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; return x
  }
  for (const [i, text] of [[0, '출발 · 도착'], [Math.round(n / 3), '기계연 중장비 레이스'], [Math.round((n * 2) / 3), '조금만 더!']] as const) {
    const s = t.line[i], yaw = Math.atan2(-s.dz, s.dx), w = s.edge + 1.3
    for (const o of [-1, 1]) truss.box(s.x - s.dz * o * w, s.y - 1, s.z + s.dx * o * w, 0.3, 6.6, 0.3, yaw, [0.75, 0.77, 0.8])
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.05, w * 2), [0, 1, 2, 3, 4, 5].map(k => new THREE.MeshStandardMaterial(k < 2 ? { map: sign(text), roughness: 0.6 } : { color: 0x333a44 })))
    face.position.set(s.x, s.y + 5, s.z); face.rotation.y = yaw; face.castShadow = true; group.add(face)
  }
  const gates = new THREE.Mesh(truss.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 })); gates.castShadow = true; group.add(gates)

  // arrows on the outside of every corner that needs a drift
  const face = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64
    const g = c.getContext('2d')!; g.fillStyle = '#15181d'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#ffb400'
    for (const x of [14, 50, 86]) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 14, 8); g.lineTo(x + 30, 32); g.lineTo(x + 14, 56); g.lineTo(x, 56); g.lineTo(x + 16, 32); g.fill() }
    const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; return x
  })()
  const left: THREE.Matrix4[] = [], right: THREE.Matrix4[] = []
  for (let i = 0; i < n; i += 4) {
    const s = t.line[i]
    if (Math.abs(s.bend) < 0.035) continue
    // a left bend throws karts to the right; the board looks back at whoever is coming
    const o = s.bend > 0 ? 1 : -1, x = s.x - s.dz * o * (s.edge + 1.5), z = s.z + s.dx * o * (s.edge + 1.5), yaw = Math.atan2(-s.dx * 0.75 + s.dz * o * 0.65, -s.dz * 0.75 - s.dx * o * 0.65)
    ;(o > 0 ? left : right).push(new THREE.Matrix4().compose(new THREE.Vector3(x, s.y + 1.35, z), q.setFromAxisAngle(Y, yaw), one).clone())
  }
  for (const [ms, flip] of [[left, -1], [right, 1]] as const) {
    const g = new THREE.PlaneGeometry(2.4, 1.2), uv = g.attributes.uv
    if (flip < 0) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: face, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.6 }), Math.max(1, ms.length))
    im.count = ms.length
    ms.forEach((b, i) => im.setMatrixAt(i, b)); im.computeBoundingSphere(); im.castShadow = true
    group.add(im)
  }
  return group
}
