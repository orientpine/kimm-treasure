import * as THREE from 'three'
import { heightAt, type Pt } from '../shared/campus'
import { DOOR_R, KINDS } from '../shared/rules'
import type { Item } from '../shared/run'

const COLORS = [0xb5652b, 0xd5dbe0, 0xffb91f, 0xffa800]

const gear = () => {
  const s = new THREE.Shape(), n = 10
  for (let i = 0; i < n * 4; i++) {
    const a = (i / (n * 4)) * Math.PI * 2, r = i % 4 < 2 ? 0.46 : 0.34
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(r, 0)
  }
  s.closePath()
  s.holes.push(new THREE.Path().absarc(0, 0, 0.15, 0, Math.PI * 2, true))
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 })
  g.translate(0, 0, -0.05)
  return g
}

export class Treasures {
  group = new THREE.Group()
  private items = new Map<number, { mesh: THREE.Object3D; kind: number; got: number }>()
  private geo = gear()
  private mats = COLORS.map((c, i) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.95, roughness: i === 0 ? 0.35 : 0.2, emissive: c, emissiveIntensity: 0.12, envMapIntensity: 1.6 }))
  private glow: THREE.Texture

  constructor(private robot: THREE.Group) {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 4, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,.85)'); r.addColorStop(0.3, 'rgba(255,255,255,.25)'); r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    this.glow = new THREE.CanvasTexture(c)
  }

  add({ id, x, z, kind }: Item) {
    if (this.items.has(id)) return
    const holder = new THREE.Group()
    if (KINDS[kind].points === 200) {
      const bot = this.robot.clone()
      bot.scale.setScalar(0.24)
      bot.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.material = this.mats[kind] })
      bot.position.y = -0.4
      holder.add(bot)
    } else {
      const m = new THREE.Mesh(this.geo, this.mats[kind]); m.castShadow = true
      holder.add(m)
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: COLORS[kind], blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }))
    halo.scale.setScalar(kind > 1 ? 2.6 : 1.9)
    holder.add(halo)
    holder.position.set(x, heightAt(x, z) + 1, z)
    this.group.add(holder)
    this.items.set(id, { mesh: holder, kind, got: 0 })
  }

  take(id: number) { const i = this.items.get(id); if (i) i.got = 1 }
  clear() { this.group.clear(); this.items.clear() }

  update(t: number, dt: number) {
    for (const [id, i] of this.items) {
      i.mesh.rotation.y = t * (i.got ? 14 : 1.8)
      if (!i.got) continue
      i.got -= dt * 2.2
      i.mesh.position.y += dt * 4; i.mesh.scale.setScalar(Math.max(0.01, i.got))
      if (i.got <= 0) { this.group.remove(i.mesh); this.items.delete(id) }
    }
  }
}

/** The ring on the ground at a stop; it only fades in when the runner is close, so finding the building stays the challenge. */
export class StopRing {
  mesh = new THREE.Group()
  private mat = new THREE.MeshBasicMaterial({ color: 0x25d07a, transparent: true, side: THREE.DoubleSide, depthWrite: false })
  private wall: THREE.MeshBasicMaterial
  private at: Pt | null = null

  constructor() {
    const c = document.createElement('canvas'); c.width = 4; c.height = 64
    const g = c.getContext('2d')!, r = g.createLinearGradient(0, 0, 0, 64)
    r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(255,255,255,.75)')
    g.fillStyle = r; g.fillRect(0, 0, 4, 64)
    this.wall = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0x25d07a, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    const ring = new THREE.Mesh(new THREE.RingGeometry(DOOR_R - 0.25, DOOR_R, 64).rotateX(-Math.PI / 2), this.mat); ring.position.y = 0.12
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(DOOR_R, DOOR_R, 2.6, 48, 1, true), this.wall); wall.position.y = 1.3
    this.mesh.add(ring, wall)
    this.mesh.visible = false
  }

  set(p: Pt | null) { this.at = p; if (p) this.mesh.position.set(p[0], heightAt(...p), p[1]) }

  update(x: number, z: number, t: number) {
    if (!this.at) { this.mesh.visible = false; return }
    const k = Math.max(0, Math.min(1, (34 - Math.hypot(x - this.at[0], z - this.at[1])) / 12))
    this.mesh.visible = k > 0
    this.mat.opacity = k * 0.9
    this.wall.opacity = k * (0.5 + 0.15 * Math.sin(t * 4))
  }
}
