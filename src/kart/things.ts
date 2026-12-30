import * as THREE from 'three'
import type { Item, Race } from '../../shared/race'
import { Mesher, type RGB } from '../mesher'

const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 })
const cog = () => {
  const s = new THREE.Shape(), n = 9
  for (let i = 0; i < n * 4; i++) { const a = (i / (n * 4)) * Math.PI * 2, r = i % 4 < 2 ? 0.62 : 0.48; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r) }
  const h = new THREE.Path(); h.absarc(0, 0, 0.2, 0, Math.PI * 2, true); s.holes.push(h)
  return new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 8 }).translate(0, 0, -0.1)
}
const cone = () => { const m = new Mesher(), O: RGB = [1, 0.3, 0.03], W: RGB = [0.95, 0.95, 0.93]; m.box(0, 0, 0, 0.95, 0.08, 0.95, 0, O); for (const [y0, y1, r0, r1, c] of [[0.08, 0.42, 0.36, 0.26, O], [0.42, 0.64, 0.26, 0.195, W], [0.64, 0.86, 0.195, 0.13, O], [0.86, 0.98, 0.13, 0.095, W], [0.98, 1.12, 0.095, 0.05, O]] as [number, number, number, number, RGB][]) m.drum(0, 0, y0, y1, r0, r1, 12, c); return m.geometry() }
const heap = () => { const g = new THREE.IcosahedronGeometry(1.15, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.86 + 0.2 * Math.sin(p.getX(i) * 7 + p.getZ(i) * 5); p.setXYZ(i, p.getX(i) * k, Math.max(-0.1, p.getY(i) * 0.62 * k), p.getZ(i) * k) } g.computeVertexNormals(); return g }

/** Cog boxes on the road, traps and the magnet's pull. */
export class Things {
  private boxes: THREE.InstancedMesh
  private pool = { dirt: [] as THREE.Mesh[], cone: [] as THREE.Mesh[] }
  private beams: THREE.Mesh[] = []
  private shapes = { dirt: heap(), cone: cone() }
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private Y = new THREE.Vector3(0, 1, 0)

  constructor(private scene: THREE.Scene, private race: Race) {
    this.boxes = new THREE.InstancedMesh(cog(), new THREE.MeshPhysicalMaterial({ color: 0xffb400, roughness: 0.25, metalness: 0.5, emissive: 0xff8a00, emissiveIntensity: 0.35, clearcoat: 1 }), Math.max(1, race.boxes.length))
    this.boxes.castShadow = true; this.boxes.frustumCulled = false; this.boxes.count = race.boxes.length
    scene.add(this.boxes)
  }
  remove() { this.scene.remove(this.boxes, ...this.pool.dirt, ...this.pool.cone, ...this.beams) }

  draw(time: number) {
    this.race.boxes.forEach((b, i) => {
      const back = Math.min(1, Math.max(0, (this.race.tick - b.back) / 20 + (b.back ? 0 : 1)))
      this.m.compose(this.p.set(b.x, b.y + 0.95 + Math.sin(time * 2.4 + i) * 0.1, b.z), this.q.setFromAxisAngle(this.Y, time * 2.2 + i), this.s.setScalar(b.back > this.race.tick ? 0.0001 : Math.max(0.0001, back)))
      this.boxes.setMatrixAt(i, this.m)
    })
    this.boxes.instanceMatrix.needsUpdate = true
    for (const kind of ['dirt', 'cone'] as const) {
      const live = this.race.traps.filter(t => t.kind === kind), pool = this.pool[kind]
      while (pool.length < live.length) { const o = new THREE.Mesh(this.shapes[kind], kind === 'dirt' ? new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 }) : mat); o.castShadow = true; pool.push(o); this.scene.add(o) }
      pool.forEach((o, i) => { const t = live[i]; o.visible = !!t; if (t) { o.position.set(t.x, t.y, t.z); if (kind === 'cone') o.rotation.y = time * 12; o.scale.setScalar(Math.min(1, (this.race.tick - t.born) / 8 + 0.2)) } })
    }
    const pulls = this.race.racers.filter(r => r.pull > 0 && this.race.find(r.prey))
    while (this.beams.length < pulls.length) { const o = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0.75 })); this.beams.push(o); this.scene.add(o) }
    this.beams.forEach((o, i) => { const r = pulls[i]; o.visible = !!r; if (!r) return; const a = r.k, b = this.race.find(r.prey)!.k, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dz); o.position.set(a.x + dx / 2, a.y + dy / 2 + 0.9, a.z + dz / 2); o.rotation.set(0, Math.atan2(-dz, dx), Math.atan2(dy, l)); o.scale.set(l, 1 + Math.sin(time * 40) * 0.5, 1 + Math.cos(time * 40) * 0.5) })
  }
}

const svg = (body: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`
export const ICON: Record<Item, string> = {
  jet: svg('<path d="M14 6h20v18l-4 6H18l-4-6z" fill="#e9eef6"/><path d="M19 10h10v8H19z" fill="#0d3f94"/><path d="M17 31h14l-3 7-4 8-4-8z" fill="#ff8a1f"/><path d="M21 31h6l-3 9z" fill="#ffe14d"/>'),
  dirt: svg('<path d="M3 40c5-3 7-14 14-18 4-8 11-8 15 0 7 3 8 15 13 18z" fill="#a06a35"/><path d="M12 33l4-3 3 4zm12-10l4-2 1 4zm6 12l4-3 2 4z" fill="#6d4420"/>'),
  cone: svg('<path d="M20 5h8l9 34H11z" fill="#ff5a14"/><path d="M17.500 15h13l2 8h-17zm-3.300 13h19.600l1.600 6H12.600z" fill="#fff"/><path d="M5 38h38v5H5z" fill="#ff5a14"/>'),
  magnet: svg('<path d="M8 6h11v19a5 5 0 0 0 10 0V6h11v19a16 16 0 0 1-32 0z" fill="#d8321f"/><path d="M8 6h11v8H8zm21 0h11v8H29z" fill="#e9eef6"/>'),
  shield: svg('<path d="M24 4l17 6v12c0 11-7 18-17 22C14 40 7 33 7 22V10z" fill="#36b7ff"/><path d="M24 9l12 4v9c0 8-5 13-12 17z" fill="#bfeaff"/>'),
}
