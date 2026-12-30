import * as THREE from 'three'

const MAX = 700
/** Dust, sparks and flames: one draw call for all of them, oldest reused first. */
export class Sparkle {
  readonly points: THREE.Points
  private n = 0
  /** False once the last one has faded and its size of nothing has been sent, so a clean drive sends nothing at all. */
  private alive = false
  private pos = new Float32Array(MAX * 3); private vel = new Float32Array(MAX * 3); private col = new Float32Array(MAX * 4)
  private life = new Float32Array(MAX); private span = new Float32Array(MAX); private size = new Float32Array(MAX); private grow = new Float32Array(MAX); private fall = new Float32Array(MAX); private now = new Float32Array(MAX)
  constructor() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('tone', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.now, 1))
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { tall: { value: 800 } },
      vertexShader: 'attribute float size; attribute vec4 tone; varying vec4 c; uniform float tall; void main(){ c = tone; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(220., size * tall / max(.2, -p.z)); }',
      fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .25, d) * c.a; if (a < .01) discard; gl_FragColor = vec4(c.rgb, a); }',
    }))
    this.points.frustumCulled = false
    this.points.visible = false
  }
  set tall(v: number) { (this.points.material as THREE.ShaderMaterial).uniforms.tall.value = v }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: readonly [number, number, number], alpha: number, size: number, life: number, grow = 1, fall = 0) {
    const i = this.n++ % MAX, o = i * 3, t = i * 4, { pos, vel, col } = this
    pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; vel[o] = vx; vel[o + 1] = vy; vel[o + 2] = vz
    col[t] = c[0]; col[t + 1] = c[1]; col[t + 2] = c[2]; col[t + 3] = alpha
    this.life[i] = this.span[i] = life; this.size[i] = size; this.grow[i] = grow; this.fall[i] = fall
    this.alive = this.points.visible = true
  }
  update(dt: number) {
    if (!this.alive) return
    let alive = false
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.now[i] = 0; continue }
      alive = true
      this.life[i] -= dt
      const k = Math.max(0, this.life[i] / this.span[i]), o = i * 3
      this.vel[o + 1] -= this.fall[i] * dt
      for (let a = 0; a < 3; a++) this.pos[o + a] += this.vel[o + a] * dt
      this.now[i] = this.size[i] * (1 + (this.grow[i] - 1) * (1 - k)) * Math.min(1, k * 4)
      this.col[i * 4 + 3] *= 1 - dt * (0.6 / this.span[i])
    }
    const { position, tone, size } = this.points.geometry.attributes
    position.needsUpdate = tone.needsUpdate = size.needsUpdate = true
    this.alive = this.points.visible = alive
  }
}

const MARKS = 500
/** Black tyre marks left by a drift. */
export class Marks {
  readonly mesh: THREE.Mesh
  private pos = new Float32Array(MARKS * 12); private n = 0
  private last = new Map<string, Float64Array>()
  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = []
    for (let i = 0; i < MARKS; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setIndex(idx)
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10 }))
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }
  /** x, y, z of the tyre and the unit vector across it; call every frame while it slides, stop to lift the pen. */
  draw(key: string, x: number, y: number, z: number, ax: number, az: number) {
    const w = 0.13, x0 = x - ax * w, z0 = z - az * w, x1 = x + ax * w, z1 = z + az * w, up = y + 0.1, p = this.last.get(key)
    if (p && Math.hypot(p[0] - x0, p[2] - z0) < 0.35) return
    const now = p ?? new Float64Array(6)
    if (p) {
      const { pos } = this, o = (this.n++ % MARKS) * 12, at = this.mesh.geometry.attributes.position as THREE.BufferAttribute
      pos.set(p, o); pos[o + 6] = x1; pos[o + 7] = up; pos[o + 8] = z1; pos[o + 9] = x0; pos[o + 10] = up; pos[o + 11] = z0
      at.addUpdateRange(o, 12); at.needsUpdate = true
      this.mesh.visible = true
    }
    now[0] = x0; now[1] = up; now[2] = z0; now[3] = x1; now[4] = up; now[5] = z1
    this.last.set(key, now)
  }
  lift(key: string) { this.last.delete(key) }
}
