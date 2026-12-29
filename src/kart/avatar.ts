import * as THREE from 'three'
import { level, speedOf, wrap, type Feel, type Kart } from '../../shared/kart'
import type { Racer } from '../../shared/race'
import type { Track } from '../../shared/tracks'
import { FONT } from '../gate'
import { build, keep, type Machine } from './machines'
import type { Marks, Sparkle } from './sparkle'

const SPARK = [[0.6, 0.6, 0.62], [0.25, 0.7, 1], [1, 0.6, 0.1], [1, 0.25, 0.65]] as const
const bubble = new THREE.MeshPhysicalMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.28, roughness: 0.05, emissive: 0x2299ff, emissiveIntensity: 0.5, depthWrite: false })
const mist = new THREE.MeshLambertMaterial({ color: 0xbfe6ff, emissive: 0x3a9bd8, emissiveIntensity: 0.5, transparent: true, opacity: 0.42, depthWrite: false })
const ball = keep(new THREE.SphereGeometry(1.45, 20, 14))

/** The dark patch where a machine meets the road; real shadows are soft there, and slow phones have none. */
const contact = keep(new THREE.PlaneGeometry(3.1, 2.1).rotateX(-Math.PI / 2).translate(-0.05, 0.035, 0))
let dark: THREE.MeshBasicMaterial | null = null
const darkness = () => {
  if (dark) return dark
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 6, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(0.55, 'rgba(0,0,0,.4)'); r.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  return dark = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
}

const label = (text: string) => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56
  const g = c.getContext('2d')!; g.font = `800 32px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.lineJoin = 'round'
  g.strokeStyle = 'rgba(8,16,32,.75)'; g.strokeText(text, 128, 29); g.fillStyle = '#fff'; g.fillText(text, 128, 29)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false })); s.scale.set(2.7, 0.59, 1)
  return s
}

/** One racer on screen: its machine, how it leans and squats, and the dust it throws. */
export class Avatar {
  readonly machine: Machine
  was: Kart
  x = 0; y = 0; z = 0; a = 0
  squash = 0
  private ox = 0; private oy = 0; private oz = 0; private oa = 0
  private lean = 0; private dive = 0; private wobble = Math.random() * 9; private spin = 0
  private under: THREE.Mesh | null = null
  private shield = new THREE.Mesh(ball, bubble); private tag: THREE.Sprite | null

  constructor(readonly racer: Racer, private track: Track, scene: THREE.Scene, named: boolean, private pale = false) {
    this.machine = build(racer.kind, racer.id)
    if (pale) this.machine.root.traverse(o => { if (o instanceof THREE.Mesh) { o.material = mist; o.castShadow = false } })
    else this.machine.root.add(this.under = new THREE.Mesh(contact, darkness()))
    this.was = { ...racer.k }
    this.tag = named ? label(racer.nick) : null
    this.shield.position.y = 0.95; this.machine.root.add(this.shield)
    if (this.tag) scene.add(this.tag)
    scene.add(this.machine.root)
  }
  remove(scene: THREE.Scene) {
    scene.remove(this.machine.root)
    // what only this machine used goes; wheels and the like are kept for the next one
    this.machine.root.traverse(o => { if (!(o instanceof THREE.Mesh)) return; if (o instanceof THREE.InstancedMesh) o.dispose(); if (!o.geometry.userData.shared) o.geometry.dispose() })
    if (this.tag) { scene.remove(this.tag); this.tag.material.map?.dispose(); this.tag.material.dispose() } }
  /** Its owner has just said it is somewhere else than drawn: keep the picture where it is and let it glide over. */
  shift(from: Kart) {
    const k = this.racer.k, dx = from.x - k.x, dy = from.y - k.y, dz = from.z - k.z, da = wrap(from.a - k.a)
    this.was = { ...this.was, x: this.was.x - dx, y: this.was.y - dy, z: this.was.z - dz, a: wrap(this.was.a - da) }
    if (Math.hypot(this.ox + dx, this.oz + dz) > 9) { this.ox = this.oy = this.oz = this.oa = 0; return }
    this.ox += dx; this.oy += dy; this.oz += dz; this.oa = wrap(this.oa + da)
  }
  /** Call right before the race moves on, so drawing can slide between the two states. */
  keep() { this.was = { ...this.racer.k } }
  get leaning() { return this.lean }

  draw(part: number, dt: number, time: number, feel: Feel, moving: boolean, eye: THREE.Vector3, sparkle: Sparkle, marks: Marks) {
    const { was, racer } = this, k = racer.k, mix = (p: number, q: number) => p + (q - p) * part, ease = (n: number) => 1 - Math.exp(-dt * n)
    const glide = Math.exp(-dt * 7)
    this.ox *= glide; this.oy *= glide; this.oz *= glide; this.oa *= glide
    const x = this.x = mix(was.x, k.x) + this.ox, y = this.y = mix(was.y, k.y) + this.oy, z = this.z = mix(was.z, k.z) + this.oz, a = this.a = was.a + wrap(k.a - was.a) * part + this.oa
    const v = speedOf(k), pace = v / feel.top, boost = k.boost > 0, burst = k.kick > 0 && !boost, air = k.air > 0.1, steer = racer.input.steer / 15, m = this.machine
    this.lean += ((k.drift ? -k.drift * 0.13 : steer * -0.06 * pace) - this.lean) * ease(9)
    this.dive += ((air ? Math.max(-0.3, Math.min(0.35, k.vy * 0.03)) : boost ? 0.09 : Math.max(-0.2, Math.min(0.2, k.vy * 0.035))) - this.dive) * ease(air ? 4 : 10)
    const dirt = this.track.dirt, rough = k.off || this.squash > 0.12 || (!!dirt && k.at > dirt[0] && k.at < dirt[1])
    this.squash *= 1 - ease(9); this.wobble += dt * (18 + v); this.spin = k.stun > 0 ? this.spin + dt * 14 : 0
    m.root.position.set(x, y, z); m.root.rotation.set(0, a + this.spin, 0); m.root.rotateZ(this.dive)
    m.body.rotation.x = -this.lean; m.body.position.y = Math.sin(this.wobble) * 0.006 * Math.min(1, pace) - this.squash * 0.14
    m.pose({ go: moving ? v * dt : 0, pace, steer, drift: k.drift, air, boost: boost || burst, squash: this.squash, time, dt, rough })
    if (this.under) this.under.visible = !air
    this.shield.visible = racer.shield > 0; this.shield.scale.setScalar(1 + Math.sin(time * 9) * 0.03)
    const far = Math.hypot(x - eye.x, z - eye.z)
    // one that sits right behind the camera would only fill the screen
    m.root.visible = !this.tag || far > (this.pale ? 2 : 3.8)
    if (this.tag) { this.tag.position.set(x, y + 2.75, z); this.tag.visible = far < 55 && far > 4 }
    if (!moving || far > 90 || this.pale) return

    const fx = Math.cos(a), fz = -Math.sin(a), bx = x - fx * 0.75, bz = z - fz * 0.75, ax = -fz, az = fx, id = racer.id, few = far > 25 ? 0.35 : 1, trail = m.trail
    if (k.air <= 0 && v > 5 && k.drift && trail === 'field') {
      // no tyres to smoke: the field bulges out on the side it slides to, wider with every level
      const l = level(k.charge)
      for (let i = 0; i < (2 + l * 2) * few; i++) { const q = Math.random() * 2 - 1, r = 0.85 + l * 0.22, h = Math.random() * Math.PI; sparkle.add(x + fx * q * 1.1 + ax * Math.cos(h) * r, y + 0.12 + Math.sin(h) * 0.5, z + fz * q * 1.1 + az * Math.cos(h) * r, k.vx * 0.7, 0.3, k.vz * 0.7, l ? [0.35, 0.8, 1] : [0.2, 0.45, 0.9], 0.85, 0.16 + l * 0.05, 0.24, 0.2) }
    } else if (k.air <= 0 && v > 5 && k.drift) for (const s of [-1, 1]) {
      const px = bx + ax * 0.6 * s, pz = bz + az * 0.6 * s, l = k.slid > 0 ? level(k.charge) : 0
      marks.draw(id + ',' + s, px, y, pz, ax, az)
      if (Math.random() < 0.5 * few) sparkle.add(px, y + 0.15, pz, -k.vx * 0.1 + Math.random() - 0.5, 0.8, -k.vz * 0.1 + Math.random() - 0.5, [0.86, 0.86, 0.88], 0.32, 0.5, 0.55, 3.2)
      if (l) for (let i = 0; i < 2 * few; i++) sparkle.add(px, y + 0.12, pz, k.vx * 0.45 + (Math.random() - 0.5) * 6, 1.5 + Math.random() * 3, k.vz * 0.45 + (Math.random() - 0.5) * 6, SPARK[l], 1, 0.12 + l * 0.035, 0.28, 0.6, 12)
    } else { marks.lift(id + ',-1'); marks.lift(id + ',1') }
    if (trail === 'clean' && v > 5 && Math.random() < (rough ? 0.7 : 0.25) * few) sparkle.add(bx - fx * 0.2, y + 2.15, bz - fz * 0.2, k.vx * 0.25 + (Math.random() - 0.5), 0.8, k.vz * 0.25 + (Math.random() - 0.5), [0.72, 0.95, 1], 0.4, 0.5, 0.35, 2)
    if (k.off && k.air <= 0 && v > 5 && !trail && Math.random() < 0.7 * few) sparkle.add(bx, y + 0.2, bz, (Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3, [0.45, 0.4, 0.24], 0.6, 0.55, 0.6, 2.4, 3)
    // a blue flame, shorter and slimmer than the orange one of a booster
    if (burst) for (const s of [-0.28, 0.28]) for (let i = 0; i < 2; i++) if (Math.random() < few) sparkle.add(bx + ax * s - fx * 0.3, y + 0.7, bz + az * s - fz * 0.3, k.vx * 0.7 + (Math.random() - 0.5), 0.3, k.vz * 0.7 + (Math.random() - 0.5), i ? [0.95, 0.98, 1] : [0.25, 0.6, 1], 0.95, i ? 0.2 : 0.36, 0.17, 0.3)
    if (boost) for (const s of [-0.28, 0.28]) if (Math.random() < few) sparkle.add(bx + ax * s - fx * 0.35, y + 0.75, bz + az * s - fz * 0.35, k.vx * 0.72, 0.4, k.vz * 0.72, trail === 'field' ? [0.3, 0.7, 1] : Math.random() < 0.5 ? [1, 0.72, 0.2] : [1, 0.36, 0.08], 0.95, 0.42, 0.2, 0.3)
  }
}
