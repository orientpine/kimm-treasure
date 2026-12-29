import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { heightAt } from '../shared/campus'
import { SPEED } from '../shared/rules'
import { settings } from './quality'

const HUES = ['#e8a317', '#2f6fd0', '#d1383f', '#3d9b57', '#7d55c7', '#e8e8e6', '#1fa6a0', '#e0702c']

export class Robot {
  root = new THREE.Group()
  private mix: THREE.AnimationMixer
  private acts: Record<string, THREE.AnimationAction> = {}
  private now = ''
  private tag: THREE.Sprite | null = null

  constructor(src: { scene: THREE.Group; animations: THREE.AnimationClip[] }, hue: string) {
    const body = clone(src.scene) as THREE.Group
    body.scale.setScalar(0.36)
    body.traverse(o => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = true
      m.frustumCulled = false
      const mat = (m.material as THREE.MeshStandardMaterial).clone()
      if (mat.name === 'Main') mat.color.set(hue)
      mat.roughness = 0.38; mat.metalness = 0.35
      m.material = mat
    })
    this.root.add(body)
    this.mix = new THREE.AnimationMixer(body)
    for (const a of src.animations) this.acts[a.name] = this.mix.clipAction(a)
    this.play('Idle')
  }

  private play(name: string) {
    if (this.now === name) return
    this.acts[this.now]?.fadeOut(0.16)
    this.acts[name].reset().fadeIn(0.16).play()
    this.now = name
  }

  name(text: string) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 56
    const g = c.getContext('2d')!
    g.font = '700 30px "Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    const w = Math.min(248, g.measureText(text).width + 28)
    g.fillStyle = 'rgba(16,24,38,.72)'; g.beginPath(); g.roundRect(128 - w / 2, 4, w, 48, 12); g.fill()
    g.fillStyle = '#fff'; g.fillText(text, 128, 29, 228)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false }))
    this.tag.scale.set(1.9, 0.42, 1); this.tag.position.y = 2.15
    this.root.add(this.tag)
  }

  pose(x: number, y: number, z: number, facing: number, speed: number, dt: number) {
    this.root.position.set(x, y, z)
    this.root.rotation.y = facing
    this.play(speed > 4 ? 'Running' : speed > 0.4 ? 'Walking' : 'Idle')
    this.acts.Running.timeScale = 1.15 * (speed / SPEED) + 0.25
    this.mix.update(dt)
  }

  dispose() {
    this.root.removeFromParent()
    this.root.traverse(o => { const m = (o as THREE.Mesh).material; if (m) (m as THREE.Material).dispose() })
    this.tag?.material.map?.dispose()
  }
}

type Other = { bot: Robot; x: number; z: number; r: number; tx: number; tz: number; tr: number; seen: number; v: number }

/** Other players: nearest few as animated robots, eased between 5 Hz snapshots. */
export class Crowd {
  group = new THREE.Group()
  names = new Map<number, string>()
  private others = new Map<number, Other>()
  constructor(private src: { scene: THREE.Group; animations: THREE.AnimationClip[] }) {}

  feed(list: [number, number, number, number][], now: number) {
    for (const [id, x, z, r] of list.slice(0, settings.robots)) {
      let o = this.others.get(id)
      if (!o) {
        const bot = new Robot(this.src, HUES[id % HUES.length])
        bot.name(this.names.get(id) ?? '손님')
        this.group.add(bot.root)
        this.others.set(id, (o = { bot, x, z, r, tx: x, tz: z, tr: r, seen: now, v: 0 }))
      }
      o.tx = x; o.tz = z; o.tr = r; o.seen = now
      if (Math.hypot(o.x - x, o.z - z) > 14) { o.x = x; o.z = z }
    }
    for (const [id, o] of this.others) if (now - o.seen > 900) { o.bot.dispose(); this.others.delete(id) }
  }

  clear() { for (const o of this.others.values()) o.bot.dispose(); this.others.clear(); this.names.clear() }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * 7)
    for (const o of this.others.values()) {
      const px = o.x, pz = o.z
      o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k
      o.r += Math.atan2(Math.sin(o.tr - o.r), Math.cos(o.tr - o.r)) * k
      o.v += (Math.hypot(o.x - px, o.z - pz) / Math.max(dt, 1e-3) - o.v) * Math.min(1, dt * 8)
      o.bot.pose(o.x, heightAt(o.x, o.z), o.z, o.r, o.v, dt)
    }
  }
}

export const loadRobot = (manager: THREE.LoadingManager) => new GLTFLoader(manager).loadAsync('robot.glb') as Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>
export const myRobot = (src: { scene: THREE.Group; animations: THREE.AnimationClip[] }) => new Robot(src, HUES[0])
