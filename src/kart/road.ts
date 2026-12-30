import * as THREE from 'three'
import { heightAt } from '../../shared/campus'
import { on, type Slice, type Track } from '../../shared/tracks'
import { FONT } from '../gate'
import type { Textures } from '../ground'
import { Mesher, type RGB, type V3 } from '../mesher'

const EARTH: RGB = [1.15, 0.86, 0.56], TAR: RGB = [0.62, 0.64, 0.7], LINE: RGB = [0.9, 0.9, 0.88], RED: RGB = [0.8, 0.07, 0.05], WHITE: RGB = [0.92, 0.92, 0.9], HAZARD: RGB = [1, 0.62, 0.02], INKY: RGB = [0.05, 0.05, 0.06]

/** The racing surface laid over the campus road, with kerbs where it bends, barriers at the very edge and arrows before sharp corners. */
export const road = (t: Track, tex: Textures) => {
  const group = new THREE.Group(), m = new Mesher(), tar = new Mesher(), n = t.line.length
  // several ways run over the same tarmac: each piece is drawn once, and nothing stands in the middle of another road
  const near = t.line.map((s, i) => t.line.flatMap((o, j) => (j !== i && Math.abs(o.x - s.x) + Math.abs(o.z - s.z) < 32 ? [j] : [])))
  const drawn: boolean[] = []
  for (let i = 0; i < n; i++) { const s = t.line[i]; drawn.push(!near[i].some(j => j < i && drawn[j] && t.owner[j] !== t.owner[i] && Math.hypot(t.line[j].x - s.x, t.line[j].z - s.z) < 1.15 && Math.abs(s.dx * t.line[j].dx + s.dz * t.line[j].dz) > 0.985)) }
  const inside = (x: number, z: number, i: number, reach: (s: Slice) => number, only: (j: number) => boolean) => near[i].some(j => { if (!only(j) || (t.owner[j] === t.owner[i] && Math.abs(j - i) < 14)) return false; const o = t.line[j], a = (x - o.x) * o.dx + (z - o.z) * o.dz; return Math.abs(a) < 1.4 && Math.abs((x - o.x) * -o.dz + (z - o.z) * o.dx) < reach(o) })
  const beside = (i: number, o: number): [number, number] => { const s = t.line[i]; return [s.x - s.dz * o, s.z + s.dx * o] }
  /** Whether something at this distance from the centre stands clear of every other road. */
  const clear = (i: number, o: number) => !inside(...beside(i, o), i, s => s.edge + 0.7, j => drawn[j])
  const at = (i: number, o: number, up = 0): V3 => { const s = t.line[i]; return [s.x - s.dz * o, s.y + up, s.z + s.dx * o] }
  const strip = (i: number, a0: number, a1: number, b0: number, b1: number, c: RGB, up?: number) => m.quad([at(i, a0, up), at(i, a1, up), at(on(t, i, 1), b1, up), at(on(t, i, 1), b0, up)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], c)
  for (let i = 0; i < n; i++) {
    const next = on(t, i, 1), p = t.line[i], q = t.line[next], bend = Math.max(...[-3, 0, 3].map(k => Math.abs(t.line[on(t, i, k)].bend)))
    if (!drawn[i] || next === i) continue
    const open = (o: number) => !inside(...beside(i, o), i, s => s.w - 0.3, j => drawn[j]) && !inside(...beside(next, o), next, s => s.w - 0.3, j => drawn[j])
    for (const [u, v] of [[-1, -0.5], [-0.5, 0], [0, 0.5], [0.5, 1]]) { const k = 0.94 + 0.1 * (((i * 7 + u * 4) % 5) / 5); const a = at(i, u * p.w), b = at(i, v * p.w), d = at(next, v * q.w), e = at(next, u * q.w), edge = Math.abs(u + v) > 1 ? 0.82 : 1; tar.quad([a, b, d, e], [0, 1, 0], [a, b, d, e].map(c => [c[0], c[2]]), [...((p.soil ? EARTH : TAR).map(v => v * k * edge) as RGB)]) }
    for (const s of [-1, 1]) {
      const kerb = bend > 0.022, c = kerb ? (i % 2 ? RED : WHITE) : LINE, wide = kerb ? 0.75 : 0.22
      if (!open(s * p.w)) continue
      strip(i, s * (p.w - (kerb ? 0.1 : wide)), s * (p.w + (kerb ? wide : 0)), s * (q.w - (kerb ? 0.1 : wide)), s * (q.w + (kerb ? wide : 0)), c, 0.025)
    }
    if (i % 4 < 2 && !(bend > 0.03) && open(0)) strip(i, -0.09, 0.09, -0.09, 0.09, LINE, 0.02)
  }
  // green verge out to the barriers, then an earth bank down to the land
  const bank = new Mesher(), TURF: RGB = [0.62, 0.78, 0.42], SOIL: RGB = [0.5, 0.45, 0.38]
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const next = on(t, i, 1), p = t.line[i], q = t.line[next], lip = (o: Slice) => s * (o.edge + 1.35)
    if (!drawn[i] || next === i || inside(...beside(i, s * (p.w + 0.5)), i, o => o.w, j => drawn[j])) continue
    const [a, b, c, d] = [at(i, s * p.w), at(i, lip(p)), at(next, lip(q)), at(next, s * q.w)]
    bank.quad([a, b, c, d], [0, 1, 0], [a, b, c, d].map(v => [v[0], v[2]]), TURF)
    if (!clear(i, lip(p))) continue
    const foot = (v: V3, o: Slice): V3 => { const drop = Math.max(0.1, v[1] - heightAt(v[0], v[2]) + 0.4); return [v[0] - o.dz * s * drop * 0.35, v[1] - drop, v[2] + o.dx * s * drop * 0.35] }
    bank.quad([b, foot(b, p), foot(c, q), c], [-p.dz * s, 0.4, p.dx * s], [[0, 0], [0, 1], [1, 1], [1, 0]], SOIL)
  }
  // striped jump ramps
  for (const r of t.ramps) {
    const s = t.line[r.at], P = (al: number, l: number, h: number): V3 => [s.x + s.dx * al - s.dz * l, s.y + h + 0.03, s.z + s.dz * al + s.dx * l]
    for (let k = 0; k < 10; k++) { const a = -s.w + (k * s.w) / 5, b = a + s.w / 5, c = k % 2 ? HAZARD : INKY; m.quad([P(0, a, 0), P(0, b, 0), P(r.long, b, r.high), P(r.long, a, r.high)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], c); m.quad([P(r.long, a, 0), P(r.long, b, 0), P(r.long, b, r.high), P(r.long, a, r.high)], [s.dx, 0, s.dz], [[0, 0], [1, 0], [1, 1], [0, 1]], INKY) }
  }
  const goal = t.legs[t.laps].ways[0].from
  // chequered finish line
  for (let r = 0; r < 3; r++) for (let c = 0; c < 14; c++) {
    const s = t.line[goal], w = s.w / 7, o = -s.w + c * w, P = (al: number, l: number): V3 => { const x = s.x + s.dx * al - s.dz * l, z = s.z + s.dz * al + s.dx * l; return [x, s.y + 0.1, z] }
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
    if (drawn[i]) for (const o of [-1, 1]) { if (!clear(i, o * (s.edge + 0.95))) continue; const x = s.x - s.dz * o * (s.edge + 0.95), z = s.z + s.dx * o * (s.edge + 0.95); bars.push(new THREE.Matrix4().compose(new THREE.Vector3(x, s.y, z), q.setFromAxisAngle(Y, yaw), one).clone()) }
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
    const s = t.line[i], [x, z] = beside(i, o * (s.edge + 1.25))
    if (!drawn[i] || !clear(i, o * (s.edge + 1.25))) continue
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
  for (const [i, text] of [[goal, '출발 · 골인'], [t.legs[0].ways[0].from + 62, '기계연 레이스'], [t.legs[5].ways[0].from + 70, '기계연 레이스']] as const) {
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
  const board = new THREE.MeshStandardMaterial({ map: face, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.6 })
  // what only counts on the way to one stop: walls of light across the other roads, arrows, names, and the stop itself
  const beam = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64
    const g = c.getContext('2d')!; g.fillStyle = 'rgba(255,60,40,.35)'; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(255,215,200,.95)'
    for (const x of [-32, 32]) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 32, 0); g.lineTo(x + 52, 0); g.lineTo(x + 20, 64); g.fill() }
    const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; return x
  })()
  const light = new THREE.MeshBasicMaterial({ map: beam, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }), pane = new THREE.PlaneGeometry(2.1, 1.5).translate(0, 0.95, 0)
  const paint = new THREE.MeshBasicMaterial({ color: 0x35e6ff, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -12 })
  const label = (text: string, high: number, back: string, ink: string) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, font = `900 72px ${FONT}`; g.font = font; c.width = Math.ceil(g.measureText(text).width) + 64; c.height = 112
    g.font = font; g.fillStyle = back; g.beginPath(); g.roundRect(3, 3, c.width - 6, 106, 26); g.fill(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, 60)
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, fog: false })); s.scale.set((high * c.width) / c.height, high, 1); s.renderOrder = 5
    return s
  }
  const legs = t.legs.map((leg, l) => {
    const g = new THREE.Group(), left: THREE.Matrix4[] = [], right: THREE.Matrix4[] = [], shut: THREE.Matrix4[] = [], flat = new Mesher(), done: number[] = []
    const ours = (j: number) => { const w = t.ways[t.owner[j]]; return w.leg === l || (w.leg === l + 1 && j - w.from < 12) || (w.leg === l - 1 && w.to - j < 12) }
    for (const w of leg.ways) {
      const parted = leg.ways.length > 1 && w !== leg.ways[0]
      for (let i = w.from; i <= w.to; i++) {
        const s = t.line[i], again = done.some(j => Math.abs(t.line[j].x - s.x) + Math.abs(t.line[j].z - s.z) < 1.6)
        if (!again) for (const o of [-1, 1]) {
          const [x, z] = beside(i, o * (s.edge + 0.95))
          if (!clear(i, o * (s.edge + 0.95)) && !inside(x, z, i, q => q.edge + 0.4, ours)) shut.push(new THREE.Matrix4().compose(new THREE.Vector3(x, s.y, z), q.setFromAxisAngle(Y, Math.atan2(-s.dz, s.dx)), one).clone())
        }
        if (!again && (i - w.from) % 12 === 6) {
          const P = (al: number, off: number): V3 => [s.x + s.dx * al - s.dz * off, s.y + 0.05, s.z + s.dz * al + s.dx * off]
          for (const d of [-1, 1]) flat.quad([P(0.2, 0), P(-1.5, d * 1.5), P(-0.4, d * 1.5), P(1.3, 0)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1])
        }
        if (i % 4 === 0 && Math.abs(s.bend) >= 0.035) {
          // a left bend throws karts to the right; the board looks back at whoever is coming
          const o = s.bend > 0 ? 1 : -1, [x, z] = beside(i, o * (s.edge + 1.5)), yaw = Math.atan2(-s.dx * 0.75 + s.dz * o * 0.65, -s.dz * 0.75 - s.dx * o * 0.65)
          if (clear(i, o * (s.edge + 1.5)) || !inside(x, z, i, q => q.edge + 0.4, ours)) (o > 0 ? left : right).push(new THREE.Matrix4().compose(new THREE.Vector3(x, s.y + 1.35, z), q.setFromAxisAngle(Y, yaw), one).clone())
        }
      }
      // the name of each road, a little way in where it has parted from the others
      if (leg.ways.length > 1) { const i = Array.from({ length: w.to - w.from }, (_, k) => w.from + k).find(i => !t.twins[i].some(j => Math.hypot(t.line[j].x - t.line[i].x, t.line[j].z - t.line[i].z) < 9)); if (i !== undefined) { const s = t.line[Math.min(w.to, i + 4)], b = label(w.name, 1.7, parted ? '#1f78d1' : '#e4572e', '#fff'); b.position.set(s.x, s.y + 4.6, s.z); g.add(b) } }
      for (let i = w.from; i <= w.to; i++) done.push(i)
    }
    for (const [ms, flip] of [[left, -1], [right, 1]] as const) {
      const p = new THREE.PlaneGeometry(2.4, 1.2), uv = p.attributes.uv
      if (flip < 0) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
      const im = new THREE.InstancedMesh(p, board, Math.max(1, ms.length)); im.count = ms.length
      ms.forEach((b, i) => im.setMatrixAt(i, b)); im.computeBoundingSphere(); im.castShadow = true; g.add(im)
    }
    const wall = new THREE.InstancedMesh(pane, light, Math.max(1, shut.length)); wall.count = shut.length; shut.forEach((b, i) => wall.setMatrixAt(i, b)); wall.computeBoundingSphere(); g.add(wall, new THREE.Mesh(flat.geometry(), paint))
    if (leg.to) {
      const end = t.legs[l + 1].ways[0].from, s = t.line[end], ring = new THREE.Mesh(new THREE.RingGeometry(s.edge - 0.9, s.edge, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffce1f, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -14, polygonOffsetUnits: -14 }))
      ring.position.set(s.x, s.y + 0.08, s.z)
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(s.edge, s.edge, 9, 32, 1, true).translate(0, 4.5, 0), new THREE.MeshBasicMaterial({ color: 0xffce1f, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); tube.position.copy(ring.position)
      const name = label(l === t.laps - 1 ? `골인 ${leg.to}` : `${l + 1}  ${leg.to}`, 3, '#ffce1f', '#14213a'); name.position.set(s.x, s.y + 9, s.z); g.add(ring, tube, name)
    }
    g.visible = l === 0; group.add(g)
    return g
  })
  /** Shows what belongs to the stop one is heading for. */
  return { group, show: (leg: number) => legs.forEach((g, i) => { g.visible = i === leg }) }
}
