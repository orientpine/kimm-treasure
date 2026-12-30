import * as THREE from 'three'
import { campus, edgeDist, heightAt, inPoly } from '../../shared/campus'
import type { Sparkle } from './sparkle'

/** A car knocked out of the way: where it lay before, in metres from its parking place and how far turned; where it comes down from there, how it turns and rolls over on the way, how high it flies and how far along it is, 0 to 1; and where, to which side and how fast it was hit. */
type Moved = { id: number; x: number; z: number; a: number; dx: number; dz: number; spin: number; rolls: number; high: number; t: number; side: number; fresh: boolean; hx: number; hz: number; vx: number; vz: number }
const REACH = 2.6, SECONDS = 0.8
/** Metres above the road about which a car rolls over. */
const MIDDLE = 0.7
const SPARKS = [1, 0.8, 0.35] as const, DUST = [0.62, 0.57, 0.48] as const
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), AXIS = new THREE.Vector3(), AT = new THREE.Vector3(), ROLL = new THREE.Quaternion(), TURN = new THREE.Quaternion(), TO = new THREE.Matrix4(), PART = new THREE.Matrix4()
/** Whether a car can lie there, however it is turned, without sticking into a house. */
const clear = (x: number, z: number) => !campus.buildings.some(b => inPoly(x, z, b.poly) || edgeDist(x, z, b.poly) < 2.3)
/** Parked cars that an excavator pushes out of its way. Only for the eye: whether one may drive there is settled in shared/land.ts. */
export class Shove {
  private parts = new Map<number, { mesh: THREE.InstancedMesh; at: number; home: THREE.Matrix4 }[]>()
  private moved = new Map<number, Moved>()
  private flying: Moved[] = []
  constructor(scene: THREE.Scene) {
    scene.traverse(o => { if (!(o instanceof THREE.InstancedMesh) || !o.userData.cars) return
      // a car that has flown off is still drawn when only it, and not its old place, is in sight
      o.computeBoundingSphere(); o.boundingSphere!.radius += 30
      for (let i = 0; i < o.count; i++) { const id: number = o.userData.ids?.[i] ?? i, home = new THREE.Matrix4(); o.getMatrixAt(i, home); this.parts.set(id, [...(this.parts.get(id) ?? []), { mesh: o, at: i, home }]) } })
  }
  /** Knocks away what a machine at x, z heading vx, vz touches, wherever it lies by now; with only, just that one car. True when it got hold of another car. */
  touch(x: number, z: number, vx: number, vz: number, only?: number) {
    const v = Math.hypot(vx, vz), ux = vx / v, uz = vz / v
    let any = false
    // standing beside a car is not hitting it
    if (v < 1) return any
    for (let id = 0; id < campus.cars.length; id++) {
      if (only !== undefined && id !== only) continue
      const c = campus.cars[id], was = this.moved.get(id)
      if (was && was.t < 1) continue
      const ox = was?.x ?? 0, oz = was?.z ?? 0, px = c[0] + ox, pz = c[1] + oz
      if (Math.hypot(px - x, pz - z) > REACH) continue
      // on ahead and aside, further the faster it was hit, so that it is still in sight when the digger has passed; and never into a house
      const side = ux * (pz - z) - uz * (px - x) >= 0 ? 1 : -1, far = 2.4 + Math.min(3, v * 0.12), on = 1.4 + v * 0.25
      const taken = (x: number, z: number) => campus.cars.some((o, i) => { const at = this.moved.get(i); return i !== id && Math.hypot(o[0] + (at?.x ?? 0) + (at?.dx ?? 0) - x, o[1] + (at?.z ?? 0) + (at?.dz ?? 0) - z) < 2.2 })
      const places = [side, -side].flatMap(s => [1, 0.7, 0.4, 1.4, 1.8].map(part => [(-uz * s * far + ux * on) * part, (ux * s * far + uz * on) * part])).filter(([tx, tz]) => clear(px + tx, pz + tz))
      // on top of another car rather than not at all: one that stays where it was looks as if the digger drove through it
      const [dx, dz] = places.find(([tx, tz]) => !taken(px + tx, pz + tz)) ?? places[0] ?? [0, 0]
      const m: Moved = { id, x: ox, z: oz, a: was?.a ?? 0, dx, dz, spin: side * -1.3, rolls: v > 12 && (dx || dz) ? 1 : 0, high: 0.5 + v * 0.045, t: 0, side, fresh: true, hx: (px + x) / 2, hz: (pz + z) / 2, vx, vz }
      this.moved.set(id, m); this.flying.push(m)
      any = true
    }
    return any
  }
  /** Cars that are not there in this race. */
  away(ids: Iterable<number>) { for (const id of ids) if (!this.moved.has(id) && this.parts.has(id)) { this.moved.set(id, { id, x: 0, z: 0, a: 0, dx: 0, dz: 0, spin: 0, rolls: 0, high: 0, t: 1, side: 0, fresh: false, hx: 0, hz: 0, vx: 0, vz: 0 }); for (const p of this.parts.get(id)!) { p.mesh.setMatrixAt(p.at, new THREE.Matrix4().makeScale(0, 0, 0)); p.mesh.instanceMatrix.needsUpdate = true } } }
  /** Sparks and dust fly where a car has just been hit. Says to which side the last of them went, or 0. */
  burst(sparkle: Sparkle) {
    let side = 0
    for (let i = 0; i < this.flying.length; i++) {
      const m = this.flying[i]
      if (!m.fresh) continue
      m.fresh = false; side = m.side
      // they keep up with the digger and fly out to the side of the car, or they would be behind the camera before anybody saw them
      const y = heightAt(m.hx, m.hz), v = Math.hypot(m.vx, m.vz) + 0.01, ox = (-m.vz / v) * m.side, oz = (m.vx / v) * m.side
      for (let n = 0; n < 20; n++) { const far = 2 + Math.random() * 8; sparkle.add(m.hx, y + 0.5 + Math.random() * 0.7, m.hz, m.vx * 0.95 + ox * far + (Math.random() - 0.5) * 4, 2 + Math.random() * 6, m.vz * 0.95 + oz * far + (Math.random() - 0.5) * 4, SPARKS, 1, 0.15, 0.3 + Math.random() * 0.25, 0.5, 16) }
      for (let n = 0; n < 6; n++) { const far = 1 + Math.random() * 3; sparkle.add(m.hx + (Math.random() - 0.5) * 1.6, y + 0.3, m.hz + (Math.random() - 0.5) * 1.6, m.vx * 0.85 + ox * far, 0.8 + Math.random(), m.vz * 0.85 + oz * far, DUST, 0.45, 0.7, 0.45 + Math.random() * 0.2, 2.4) }
    }
    return side
  }
  update(dt: number) {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const m = this.flying[i], c = campus.cars[m.id]
      m.t = Math.min(1, m.t + dt / SECONDS)
      const out = 1 - (1 - m.t) ** 3, x = c[0] + m.x + m.dx * out, z = c[1] + m.z + m.dz * out
      // it rolls over about its own middle, forwards along its way, and is the right way up again when it lands
      ROLL.setFromAxisAngle(AXIS.set(m.dz, 0, -m.dx).normalize(), m.rolls * Math.PI * 2 * out).multiply(TURN.setFromAxisAngle(UP, m.a + m.spin * out))
      AT.set(c[0], heightAt(c[0], c[1]) + MIDDLE, c[1]).applyQuaternion(ROLL)
      TO.compose(AT.set(x - AT.x, heightAt(x, z) + MIDDLE + Math.sin(m.t * Math.PI) * m.high - AT.y, z - AT.z), ROLL, ONE)
      for (const p of this.parts.get(m.id) ?? []) { p.mesh.setMatrixAt(p.at, PART.multiplyMatrices(TO, p.home)); p.mesh.instanceMatrix.needsUpdate = true }
      if (m.t < 1) continue
      m.x += m.dx; m.z += m.dz; m.a += m.spin; m.dx = m.dz = m.spin = 0
      this.flying[i] = this.flying[this.flying.length - 1]; this.flying.pop()
    }
  }
  /** One car back where it was parked. */
  back(id: number) { this.moved.delete(id); this.flying = this.flying.filter(m => m.id !== id); for (const p of this.parts.get(id) ?? []) { p.mesh.setMatrixAt(p.at, p.home); p.mesh.instanceMatrix.needsUpdate = true } }
  /** Everything back where it was parked, for the next race. */
  reset() { for (const id of this.moved.keys()) for (const p of this.parts.get(id) ?? []) { p.mesh.setMatrixAt(p.at, p.home); p.mesh.instanceMatrix.needsUpdate = true } this.moved.clear(); this.flying.length = 0 }
}
