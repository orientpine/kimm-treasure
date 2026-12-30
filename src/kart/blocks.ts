import * as THREE from 'three'
import { heightAt } from '../../shared/campus'
import { FIRST, type Block } from '../../shared/laid'
import { Mesher, type RGB } from '../mesher'

const RED: RGB = [0.92, 0.12, 0.05], WHITE: RGB = [0.95, 0.95, 0.92], DARK: RGB = [0.05, 0.05, 0.06], AMBER: RGB = [1.8, 0.9, 0.05]
const PAINTS: RGB[] = [[0.88, 0.89, 0.9], [0.12, 0.13, 0.15], [0.36, 0.4, 0.45], [0.1, 0.2, 0.42], [0.6, 0.07, 0.07], [0.85, 0.62, 0.1]]
const solid = new THREE.MeshLambertMaterial({ vertexColors: true })

const fence = (m: Mesher, long: number) => {
  const n = Math.max(1, Math.round(long / 1.5)), w = long / n
  for (let i = 0; i < n; i++) {
    const x = -long / 2 + (i + 0.5) * w
    // stripes that are seen from far away
    for (let s = 0; s < 4; s++) for (const y of [0.42, 0.86]) m.box(x - w / 2 + (s + 0.5) * (w / 4), y, 0, w / 4, 0.3, 0.07, 0, (s + i) % 2 ? RED : WHITE)
    for (const e of [-1, 1]) { m.box(x + e * (w / 2 - 0.08), 0, 0, 0.07, 1.25, 0.07, 0, DARK); m.box(x + e * (w / 2 - 0.08), 0, 0, 0.12, 0.07, 0.8, 0, DARK) }
  }
  for (const e of [-1, 1]) m.box(e * (long / 2 - 0.1), 1.25, 0, 0.2, 0.24, 0.2, 0, AMBER)
}
const cone = (m: Mesher) => { m.box(0, 0, 0, 0.5, 0.06, 0.5, 0, DARK); m.drum(0, 0, 0.06, 0.34, 0.2, 0.14, 10, [1, 0.32, 0.03]); m.drum(0, 0, 0.34, 0.52, 0.14, 0.1, 10, WHITE); m.drum(0, 0, 0.52, 0.8, 0.1, 0.03, 10, [1, 0.32, 0.03]) }
const car = (m: Mesher, c: RGB) => {
  m.box(0, 0.32, 0, 4.4, 0.55, 1.8, 0, c); m.box(-0.25, 0.87, 0, 2.3, 0.52, 1.56, 0, [0.07, 0.09, 0.12]); m.box(-0.25, 1.36, 0, 2.0, 0.07, 1.5, 0, c)
  for (const x of [-1.4, 1.4]) for (const z of [-0.84, 0.84]) m.box(x, 0, z, 0.66, 0.62, 0.22, 0, DARK)
  for (const z of [-0.6, 0.6]) { m.box(2.2, 0.55, z, 0.06, 0.14, 0.36, 0, WHITE); m.box(-2.2, 0.55, z, 0.06, 0.14, 0.36, 0, [0.7, 0.03, 0.03]) }
}

/** What stands in the way in a race among friends. */
export class Blocks {
  readonly group = new THREE.Group()
  private cars = new Map<number, THREE.Mesh>()
  private off = new Map<number, { o: THREE.Mesh; x: number; z: number; a: number }>()
  private flying: { o: THREE.Mesh; x: number; z: number; dx: number; dz: number; spin: number; a: number; t: number }[] = []
  show(blocks: Block[]) {
    this.clear()
    blocks.forEach((b, i) => {
      const m = new Mesher()
      if (b.kind === 'fence') fence(m, b.long); else if (b.kind === 'cone') cone(m); else car(m, PAINTS[i % PAINTS.length])
      const o = new THREE.Mesh(m.geometry(), solid)
      o.position.set(b.x, heightAt(b.x, b.z), b.z); o.rotation.y = -b.a
      this.group.add(o)
      if (b.kind === 'car') this.cars.set(FIRST + i, o)
    })
  }
  clear() { for (const o of this.group.children) (o as THREE.Mesh).geometry.dispose(); this.group.clear(); this.cars.clear(); this.off.clear(); this.flying = [] }
  /** Sends a laid car aside, away from whoever pushed it. */
  push(id: number, x: number, z: number, quietly = false) {
    const o = this.cars.get(id)
    if (!o) return
    this.cars.delete(id); this.off.set(id, { o, x: o.position.x, z: o.position.z, a: o.rotation.y })
    if (quietly) { o.visible = false; return }
    const dx = o.position.x - x, dz = o.position.z - z, l = Math.hypot(dx, dz) || 1
    this.flying.push({ o, x: o.position.x, z: o.position.z, dx: (dx / l) * 4.5, dz: (dz / l) * 4.5, spin: Math.random() < 0.5 ? 1.4 : -1.4, a: o.rotation.y, t: 0 })
  }
  /** Puts it back where it stood. */
  back(id: number) {
    const was = this.off.get(id)
    if (!was) return
    const { o, x, z, a } = was
    this.off.delete(id); this.cars.set(id, o); this.flying = this.flying.filter(f => f.o !== o)
    o.visible = true; o.position.set(x, heightAt(x, z), z); o.rotation.y = a
  }
  update(dt: number) {
    for (const f of this.flying) { f.t = Math.min(1, f.t + dt / 0.8); const out = 1 - (1 - f.t) ** 3, x = f.x + f.dx * out, z = f.z + f.dz * out; f.o.position.set(x, heightAt(x, z) + Math.sin(f.t * Math.PI) * 0.6, z); f.o.rotation.y = f.a + f.spin * out }
    this.flying = this.flying.filter(f => f.t < 1)
  }
}
