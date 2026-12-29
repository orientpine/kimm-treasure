import * as THREE from 'three'
import { campus, heightAt, inPoly, type Pt } from '../shared/campus'
import { BODY, SPEED } from '../shared/rules'

type Edge = [number, number, number, number]
const CELL = 12

/** Client-side walls, trunks, cars and piers; the server re-checks walls and speed on its own. */
export class Walls {
  private edges = new Map<number, Edge[]>()
  private posts = new Map<number, [number, number, number][]>()
  private key = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)

  constructor(piers: Pt[]) {
    for (const poly of [...campus.buildings.map(b => b.poly), campus.bound]) poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4), e: Edge = [a[0], a[1], b[0], b[1]], seen = new Set<number>()
      for (let k = 0; k <= n; k++) for (const ox of [-1, 0, 1]) for (const oz of [-1, 0, 1]) {
        const key = this.key(a[0] + ((b[0] - a[0]) * k) / n + ox * 3, a[1] + ((b[1] - a[1]) * k) / n + oz * 3)
        if (seen.has(key)) continue
        seen.add(key)
        this.push(this.edges, key, e)
      }
    })
    const post = (x: number, z: number, r: number) => this.push(this.posts, this.key(x, z), [x, z, r])
    for (const [x, z, k, s] of campus.trees) post(x, z, (k === 1 ? 0.3 : 0.24) * s)
    for (const p of piers) post(p[0], p[1], 0.65)
    for (const [x, z, a] of campus.cars) for (const o of [-1.35, 0, 1.35]) post(x + Math.cos(a + Math.PI / 2) * o, z - Math.sin(a + Math.PI / 2) * o, 0.95)
  }

  private push<T>(m: Map<number, T[]>, k: number, v: T) { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]) }

  slide(x: number, z: number): Pt {
    for (let pass = 0; pass < 3; pass++) {
      for (const [ax, az, bx, bz] of this.edges.get(this.key(x, z)) ?? []) {
        const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
        const nx = x - ax - dx * t, nz = z - az - dz * t, d = Math.hypot(nx, nz)
        if (d < BODY && d > 1e-6) { x += (nx / d) * (BODY - d); z += (nz / d) * (BODY - d) }
      }
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL)
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [px, pz, r] of this.posts.get((cx + i) * 4096 + cz + j) ?? []) {
        const nx = x - px, nz = z - pz, d = Math.hypot(nx, nz), R = r + BODY * 0.7
        if (d < R && d > 1e-6) { x += (nx / d) * (R - d); z += (nz / d) * (R - d) }
      }
    }
    return [x, z]
  }

  inside = (x: number, z: number) => campus.buildings.some(b => inPoly(x, z, b.poly))
}

export class Player {
  pos = new THREE.Vector3(campus.spawn[0], heightAt(...campus.spawn), campus.spawn[1])
  facing = 0
  yaw = -1.25
  pitch = 0.16
  speed = 0
  locked = false
  firstPerson = false
  auto: Pt[] = []
  private keys = new Set<string>()
  private stick = { x: 0, y: 0 }
  private zoom = 5.4

  constructor(canvas: HTMLElement, stickEl: HTMLElement, private walls: Walls) {
    window.addEventListener('keydown', e => { if (!(e.target instanceof HTMLInputElement)) this.keys.add(e.code) })
    window.addEventListener('keyup', e => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.keys.clear())
    this.look(canvas)
    this.thumb(stickEl)
  }

  private look(el: HTMLElement) {
    let id = -1, x = 0, y = 0
    const turn = (dx: number, dy: number, k: number) => { this.yaw -= dx * k; this.pitch = Math.max(-0.5, Math.min(1.1, this.pitch + dy * k)) }
    el.addEventListener('pointerdown', e => {
      if (id !== -1) return
      id = e.pointerId; x = e.clientX; y = e.clientY
      if (e.pointerType === 'mouse' && document.pointerLockElement !== el) Promise.resolve(el.requestPointerLock?.()).catch(() => {})
      else el.setPointerCapture(id)
    })
    el.addEventListener('pointermove', e => {
      if (document.pointerLockElement === el) return turn(e.movementX, e.movementY, 0.0023)
      if (e.pointerId !== id) return
      turn(e.clientX - x, e.clientY - y, e.pointerType === 'mouse' ? 0.004 : 0.0062)
      x = e.clientX; y = e.clientY
    })
    const up = (e: PointerEvent) => { if (e.pointerId === id) id = -1 }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', e => { this.zoom = Math.max(3, Math.min(11, this.zoom + e.deltaY * 0.004)) }, { passive: true })
    el.addEventListener('contextmenu', e => e.preventDefault())
  }

  private thumb(el: HTMLElement) {
    const nub = el.firstElementChild as HTMLElement
    let id = -1, cx = 0, cy = 0
    const set = (e: PointerEvent) => {
      const R = el.clientWidth / 2, dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / (R * 0.62))
      this.stick = { x: (dx / d) * k, y: (dy / d) * k }
      nub.style.transform = `translate(${(dx / d) * Math.min(d, R * 0.62)}px, ${(dy / d) * Math.min(d, R * 0.62)}px)`
    }
    el.addEventListener('pointerdown', e => { id = e.pointerId; el.setPointerCapture(id); const b = el.getBoundingClientRect(); cx = b.left + b.width / 2; cy = b.top + b.height / 2; set(e) })
    el.addEventListener('pointermove', e => { if (e.pointerId === id) set(e) })
    const up = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; this.stick = { x: 0, y: 0 }; nub.style.transform = '' } }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }

  place(x: number, z: number, look?: Pt) {
    this.pos.set(x, heightAt(x, z), z)
    this.speed = 0
    if (look) { this.yaw = Math.atan2(-(look[0] - x), -(look[1] - z)); this.facing = this.yaw + Math.PI }
  }

  update(dt: number) {
    const k = this.keys, on = (...c: string[]) => (c.some(x => k.has(x)) ? 1 : 0)
    let sx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + this.stick.x, sy = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp') + this.stick.y
    if (k.has('KeyQ')) this.yaw += dt * 2
    if (k.has('KeyE')) this.yaw -= dt * 2
    let m = Math.min(1, Math.hypot(sx, sy)), dir = Math.atan2(sx, sy) + this.yaw
    if (this.auto.length) {
      const [tx, tz] = this.auto[0], d = Math.hypot(tx - this.pos.x, tz - this.pos.z)
      if (d < 0.9) this.auto.shift()
      m = 1; dir = Math.atan2(tx - this.pos.x, tz - this.pos.z)
      const turn = Math.atan2(Math.sin(dir + Math.PI - this.yaw), Math.cos(dir + Math.PI - this.yaw))
      this.yaw += turn * Math.min(1, dt * 1.8)
    }
    if (this.locked) m = 0
    this.speed += (m * SPEED - this.speed) * Math.min(1, dt * 12)
    if (m > 0.05) {
      const step = Math.min(SPEED, m > 0.92 ? SPEED : this.speed) * dt, n = Math.max(1, Math.ceil(step / 0.3))
      let { x, z } = this.pos
      for (let i = 0; i < n; i++) [x, z] = this.walls.slide(x + (Math.sin(dir) * step) / n, z + (Math.cos(dir) * step) / n)
      this.pos.x = x; this.pos.z = z
      const turn = Math.atan2(Math.sin(dir - this.facing), Math.cos(dir - this.facing))
      this.facing += turn * Math.min(1, dt * 14)
    }
    this.pos.y += (heightAt(this.pos.x, this.pos.z) - this.pos.y) * Math.min(1, dt * 18)
  }

  camera(cam: THREE.PerspectiveCamera) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), dx = Math.sin(this.yaw) * cp, dz = Math.cos(this.yaw) * cp
    const head = this.pos.y + (this.firstPerson ? 1.62 : 1.75)
    if (this.firstPerson) { cam.position.set(this.pos.x, head, this.pos.z); cam.lookAt(this.pos.x - dx, head - sp, this.pos.z - dz); return }
    let d = this.zoom
    for (let s = 0.4; s <= this.zoom; s += 0.3) if (this.walls.inside(this.pos.x + dx * (s + 0.3), this.pos.z + dz * (s + 0.3))) { d = Math.max(0.5, s - 0.1); break }
    const x = this.pos.x + dx * d, z = this.pos.z + dz * d, y = Math.max(heightAt(x, z) + 0.35, head + 0.35 + sp * d)
    cam.position.set(x, y, z)
    cam.lookAt(this.pos.x, head + 0.25, this.pos.z)
  }
}
