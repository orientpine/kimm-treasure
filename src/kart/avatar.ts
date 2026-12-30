import * as THREE from 'three'
import { level, speedOf, wrap, type Feel, type Kart } from '../../shared/kart'
import type { Race } from '../../shared/race'
import { FONT } from '../gate'
import { build, keep, type Machine } from './machines'
import { settings } from '../quality'
import type { Marks, Sparkle } from './sparkle'

const SPARK = [[0.6, 0.6, 0.62], [0.25, 0.7, 1], [1, 0.6, 0.1], [1, 0.25, 0.65]] as const
const MIST = 0.42, mist = new THREE.MeshLambertMaterial({ color: 0xbfe6ff, emissive: 0x3a9bd8, emissiveIntensity: 0.5, transparent: true, opacity: MIST, depthWrite: false })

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
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = `800 32px ${FONT}`; g.font = font
  const w = Math.max(256, Math.ceil(g.measureText(text).width) + 16); c.width = w; c.height = 56
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.lineJoin = 'round'
  g.strokeStyle = 'rgba(8,16,32,.75)'; g.strokeText(text, w / 2, 29); g.fillStyle = '#fff'; g.fillText(text, w / 2, 29)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false })); s.scale.set(2.7 * w / 256, 0.59, 1)
  return s
}

/** One racer on screen: its machine, how it leans and squats, and the dust it throws. */
/** Tells the tyre marks of one machine from those of another. */
let made = 0
export class Avatar {
  private readonly id = made++
  readonly machine: Machine
  was: Kart
  x = 0; y = 0; z = 0; a = 0
  squash = 0
  /** The digger's arm swinging at what it has hit: -1 to the left, 1 to the right, fading. */
  swing = 0
  private lean = 0; private dive = 0; private wobble = Math.random() * 9
  private under: THREE.Mesh | null = null
  private tag: THREE.Sprite | null

  constructor(readonly racer: Race, scene: THREE.Scene, private pale = false, named = pale) {
    this.machine = build(racer.kind, racer.kind % 4)
    if (pale) this.machine.root.traverse(o => { if (o instanceof THREE.Mesh) { o.material = mist; o.castShadow = false } })
    else this.machine.root.add(this.under = new THREE.Mesh(contact, darkness()))
    // the one shadow picture of the campus has nothing that moves in it; the dark patch underneath has to do
    if (settings.still) this.machine.root.traverse(o => { o.castShadow = false })
    this.was = { ...racer.k }
    this.tag = named ? label(racer.nick) : null
    if (this.tag) scene.add(this.tag)
    scene.add(this.machine.root)
  }
  remove(scene: THREE.Scene) {
    scene.remove(this.machine.root)
    // what only this machine used goes; wheels and the like are kept for the next one
    this.machine.root.traverse(o => { if (!(o instanceof THREE.Mesh)) return; if (o instanceof THREE.InstancedMesh) o.dispose(); if (!o.geometry.userData.shared) o.geometry.dispose() })
    if (this.tag) { scene.remove(this.tag); this.tag.material.map?.dispose(); this.tag.material.dispose() } }
  /** Out of sight, while what was prepared to draw it stays ready for the next ghost. */
  rest() { this.machine.root.visible = false; if (this.tag) this.tag.visible = false }
  /** While large words stand on the screen the name would tangle with them. */
  unnamed = false
  /** Call right before the race moves on, so drawing can slide between the two states. */
  keep() { this.was = { ...this.racer.k } }
  get leaning() { return this.lean }

  draw(part: number, dt: number, time: number, feel: Feel, moving: boolean, eye: THREE.Vector3, sparkle: Sparkle, marks: Marks) {
    const { was, racer } = this, k = racer.k, mix = (p: number, q: number) => p + (q - p) * part, ease = (n: number) => 1 - Math.exp(-dt * n)
    const x = this.x = mix(was.x, k.x), y = this.y = mix(was.y, k.y), z = this.z = mix(was.z, k.z), a = this.a = was.a + wrap(k.a - was.a) * part
    const v = speedOf(k), pace = v / feel.top, boost = k.boost > 0, burst = k.kick > 0 && !boost, air = k.air > 0.1, steer = racer.input.steer / 15, m = this.machine
    this.lean += ((k.drift ? -k.drift * 0.13 : steer * -0.06 * pace) - this.lean) * ease(9)
    this.dive += ((air ? Math.max(-0.3, Math.min(0.35, k.vy * 0.03)) : boost ? 0.09 : Math.max(-0.2, Math.min(0.2, k.vy * 0.035))) - this.dive) * ease(air ? 4 : 10)
    const rough = k.off || this.squash > 0.12
    this.squash *= 1 - ease(9); this.swing *= 1 - ease(5); this.wobble += dt * (18 + v)
    m.root.position.set(x, y, z); m.root.rotation.set(0, a, 0); m.root.rotateZ(this.dive)
    m.body.rotation.x = -this.lean; m.body.position.y = Math.sin(this.wobble) * 0.006 * Math.min(1, pace) - this.squash * 0.14
    m.pose({ go: moving ? v * dt : 0, pace, steer, drift: k.drift, air, boost: boost || burst, squash: this.squash, time, dt, rough, leap: burst, swing: this.swing })
    if (this.under) this.under.visible = !air
    const far = Math.hypot(x - eye.x, z - eye.z)
    // one that sits right behind the camera would only fill the screen, so a ghost thins out as it comes up; level with the player it is five metres away and whole
    m.root.visible = !this.tag || far > 2
    if (this.pale) mist.opacity = MIST * Math.min(1, Math.max(0, (far - 2) / 2.6))
    if (this.tag) { this.tag.position.set(x, y + 2.75, z); // the count to the start stands where the name would be
      this.tag.visible = moving && !this.unnamed && far < 25 && far > 4
      // as large on the screen at twenty metres as at nine, or it is a smudge
      const s = this.tag.userData.s ??= this.tag.scale.clone(); this.tag.scale.copy(s).multiplyScalar(Math.max(1, far / 9 * Math.min(1.7, Math.max(1, 800 / innerHeight)))) }
    if (!moving || far > 90 || this.pale) return

    const fx = Math.cos(a), fz = -Math.sin(a), bx = x - fx * 0.75, bz = z - fz * 0.75, ax = -fz, az = fx, trail = m.trail
    if (k.air <= 0 && v > 5 && k.drift && trail === 'field') {
      // no tyres to smoke: the field bulges out on the side it slides to, wider with every level
      const l = level(k.charge)
      for (let i = 0; i < (2 + l * 2); i++) { const q = Math.random() * 2 - 1, r = 0.85 + l * 0.22, h = Math.random() * Math.PI; sparkle.add(x + fx * q * 1.1 + ax * Math.cos(h) * r, y + 0.12 + Math.sin(h) * 0.5, z + fz * q * 1.1 + az * Math.cos(h) * r, k.vx * 0.7, 0.3, k.vz * 0.7, l ? [0.35, 0.8, 1] : [0.2, 0.45, 0.9], 0.85, 0.16 + l * 0.05, 0.24, 0.2) }
    } else if (k.air <= 0 && v > 5 && k.drift) for (const s of [-1, 1]) {
      const px = bx + ax * 0.6 * s, pz = bz + az * 0.6 * s, l = k.slid > 0 ? level(k.charge) : 0
      marks.draw(`${this.id} ${s}`, px, y, pz, ax, az)
      if (Math.random() < 0.5) sparkle.add(px, y + 0.15, pz, -k.vx * 0.1 + Math.random() - 0.5, 0.8, -k.vz * 0.1 + Math.random() - 0.5, [0.86, 0.86, 0.88], 0.32, 0.5, 0.55, 3.2)
      if (l) for (let i = 0; i < 2; i++) sparkle.add(px, y + 0.12, pz, k.vx * 0.45 + (Math.random() - 0.5) * 6, 1.5 + Math.random() * 3, k.vz * 0.45 + (Math.random() - 0.5) * 6, SPARK[l], 1, 0.12 + l * 0.035, 0.28, 0.6, 12)
    } else { marks.lift(`${this.id} -1`); marks.lift(`${this.id} 1`) }
    if (trail === 'clean' && v > 5 && Math.random() < (rough ? 0.7 : 0.25)) sparkle.add(bx - fx * 0.2, y + 2.15, bz - fz * 0.2, k.vx * 0.25 + (Math.random() - 0.5), 0.8, k.vz * 0.25 + (Math.random() - 0.5), [0.72, 0.95, 1], 0.4, 0.5, 0.35, 2)
    if (k.off && k.air <= 0 && v > 5 && !trail && Math.random() < 0.7) sparkle.add(bx, y + 0.2, bz, (Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3, [0.45, 0.4, 0.24], 0.6, 0.55, 0.6, 2.4, 3)
    // a blue flame, shorter and slimmer than the orange one of a booster
    if (burst) for (const s of [-0.28, 0.28]) for (let i = 0; i < 2; i++) sparkle.add(bx + ax * s - fx * 0.3, y + 0.7, bz + az * s - fz * 0.3, k.vx * 0.7 + (Math.random() - 0.5), 0.3, k.vz * 0.7 + (Math.random() - 0.5), i ? [0.95, 0.98, 1] : [0.25, 0.6, 1], 0.95, i ? 0.2 : 0.36, 0.17, 0.3)
    if (boost) for (const s of [-0.28, 0.28]) sparkle.add(bx + ax * s - fx * 0.35, y + 0.75, bz + az * s - fz * 0.35, k.vx * 0.72, 0.4, k.vz * 0.72, trail === 'field' ? [0.3, 0.7, 1] : Math.random() < 0.5 ? [1, 0.72, 0.2] : [1, 0.36, 0.08], 0.95, 0.42 * (m.flame ?? 1), 0.2, 0.3)
  }
}
