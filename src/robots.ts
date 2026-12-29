import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { heightAt } from '../shared/campus'
import { SPEED } from '../shared/rules'

const HUES = ['#e8a317', '#2f6fd0', '#d1383f', '#3d9b57', '#7d55c7', '#e8e8e6', '#1fa6a0', '#e0702c']

export class Robot {
  root = new THREE.Group()
  private mix: THREE.AnimationMixer
  private acts: Record<string, THREE.AnimationAction> = {}
  private now = ''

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
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false }))
    tag.scale.set(1.9, 0.42, 1); tag.position.y = 2.15
    this.root.add(tag)
  }

  pose(x: number, y: number, z: number, facing: number, speed: number, dt: number) {
    this.root.position.set(x, y, z)
    this.root.rotation.y = facing
    this.play(speed > 4 ? 'Running' : speed > 0.4 ? 'Walking' : 'Idle')
    this.acts.Running.timeScale = 1.15 * (speed / SPEED) + 0.25
    this.mix.update(dt)
  }

}

/** A see-through runner that replays the player's own best run. */
export class Ghost {
  private bot: Robot
  private path: [number, number, number][] = []
  private i = 0
  private x = 0
  private z = 0
  private r = 0

  constructor(src: { scene: THREE.Group; animations: THREE.AnimationClip[] }, scene: THREE.Scene) {
    this.bot = new Robot(src, '#cfe2ff')
    this.bot.root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) { m.transparent = true; m.opacity = 0.38; m.depthWrite = false; o.castShadow = false } })
    this.bot.name('내 최고 기록')
    this.bot.root.visible = false
    scene.add(this.bot.root)
  }

  set(path: [number, number, number][]) { this.path = path; this.i = 0; this.bot.root.visible = false; if (path[0]) [, this.x, this.z] = path[0] }

  update(t: number, dt: number) {
    const p = this.path
    if (!p.length || t < 0) return
    while (this.i < p.length - 2 && p[this.i + 1][0] < t) this.i++
    const a = p[this.i], b = p[Math.min(p.length - 1, this.i + 1)], k = Math.max(0, Math.min(1, (t - a[0]) / Math.max(1, b[0] - a[0])))
    const x = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k, v = Math.hypot(x - this.x, z - this.z) / Math.max(dt, 1e-3)
    if (v > 0.5) this.r = Math.atan2(x - this.x, z - this.z)
    this.x = x; this.z = z
    this.bot.root.visible = t < p[p.length - 1][0] + 1500
    this.bot.pose(x, heightAt(x, z), z, this.r, v, dt)
  }
}

export const loadRobot = (manager: THREE.LoadingManager) => new GLTFLoader(manager).loadAsync('robot.glb') as Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>
export const myRobot = (src: { scene: THREE.Group; animations: THREE.AnimationClip[] }) => new Robot(src, HUES[0])
