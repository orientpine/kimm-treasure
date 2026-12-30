import * as THREE from 'three'
import { campus, heightAt } from '../../shared/campus'

type Moved = { x: number; z: number; spin: number; t: number }
const REACH = 2.6, SECONDS = 0.7
/** Parked cars that an excavator pushes out of its way. Only for the eye: whether one may drive there is settled in shared/land.ts. */
export class Shove {
  private parts = new Map<number, { mesh: THREE.InstancedMesh; at: number; home: THREE.Matrix4 }[]>()
  private moved = new Map<number, Moved>()
  constructor(scene: THREE.Scene) {
    scene.traverse(o => { if (!(o instanceof THREE.InstancedMesh) || !o.userData.cars) return; for (let i = 0; i < o.count; i++) { const id: number = o.userData.ids?.[i] ?? i, home = new THREE.Matrix4(); o.getMatrixAt(i, home); this.parts.set(id, [...(this.parts.get(id) ?? []), { mesh: o, at: i, home }]) } })
  }
  /** Moves away what a machine at x, z heading vx, vz touches. True when it got hold of another car. */
  touch(x: number, z: number, vx: number, vz: number) {
    let any = false
    campus.cars.forEach(([cx, cz], id) => {
      if (this.moved.has(id) || Math.hypot(cx - x, cz - z) > REACH) return
      const v = Math.hypot(vx, vz) + 0.01, side = (vx * (cz - z) - vz * (cx - x)) / v >= 0 ? 1 : -1, far = 2.2 + Math.min(2.5, v * 0.12)
      this.moved.set(id, { x: (-vz / v) * side * far + (vx / v) * 1.4, z: (vx / v) * side * far + (vz / v) * 1.4, spin: side * -0.9, t: 0 })
      any = true
    })
    return any
  }
  /** Cars that are not there in this race. */
  away(ids: Iterable<number>) { for (const id of ids) if (!this.moved.has(id) && this.parts.has(id)) { this.moved.set(id, { x: 0, z: 0, spin: 0, t: 1 }); for (const p of this.parts.get(id)!) { p.mesh.setMatrixAt(p.at, new THREE.Matrix4().makeScale(0, 0, 0)); p.mesh.instanceMatrix.needsUpdate = true } } }
  update(dt: number) {
    for (const [id, m] of this.moved) {
      if (m.t >= 1) continue
      m.t = Math.min(1, m.t + dt / SECONDS)
      const [cx, cz] = campus.cars[id], out = 1 - (1 - m.t) ** 3, x = cx + m.x * out, z = cz + m.z * out
      const to = new THREE.Matrix4().makeTranslation(x, heightAt(x, z) + Math.sin(m.t * Math.PI) * 0.5, z).multiply(new THREE.Matrix4().makeRotationY(m.spin * out)).multiply(new THREE.Matrix4().makeTranslation(-cx, -heightAt(cx, cz), -cz))
      for (const p of this.parts.get(id) ?? []) { p.mesh.setMatrixAt(p.at, to.clone().multiply(p.home)); p.mesh.instanceMatrix.needsUpdate = true }
    }
  }
  /** Everything back where it was parked, for the next race. */
  reset() { for (const id of this.moved.keys()) for (const p of this.parts.get(id) ?? []) { p.mesh.setMatrixAt(p.at, p.home); p.mesh.instanceMatrix.needsUpdate = true } this.moved.clear() }
}
