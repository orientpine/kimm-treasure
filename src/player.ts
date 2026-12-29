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
  private turned = 0
  private letGo = () => {}
  /** True while the player is in the world rather than in a menu. */
  live = false
  onTurned: () => void = () => {}

  constructor(canvas: HTMLElement, stickEl: HTMLElement, private walls: Walls) {
    window.addEventListener('keydown', e => { if (!(e.target instanceof HTMLInputElement)) this.keys.add(e.code) })
    window.addEventListener('keyup', e => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.keys.clear())
    document.addEventListener('visibilitychange', () => { this.keys.clear(); this.letGo() })
    this.mouse(canvas)
    this.touch(stickEl)
  }

  private turn(dx: number, dy: number, k: number) {
    this.yaw -= dx * k
    this.pitch = Math.max(-0.5, Math.min(1.1, this.pitch + dy * k))
    if ((this.turned += Math.abs(dx)) > 60) this.onTurned()
  }

  /** Hold and drag always turns the view; a plain click also hands the mouse over where the browser allows it. */
  private mouse(el: HTMLElement) {
    let held = false, moved = 0
    el.addEventListener('mousedown', e => { if (e.button === 0) { held = true; moved = 0 } })
    window.addEventListener('mousemove', e => {
      if (document.pointerLockElement === el) return this.turn(e.movementX, e.movementY, 0.0023)
      if (!held || !this.live) return
      moved += Math.abs(e.movementX) + Math.abs(e.movementY)
      this.turn(e.movementX, e.movementY, 0.005)
    })
    window.addEventListener('mouseup', () => {
      if (held && moved < 4 && this.live && el.requestPointerLock) Promise.resolve(el.requestPointerLock()).catch(() => { /* refused: dragging still turns the view */ })
      held = false
    })
    el.addEventListener('wheel', e => { this.zoom = Math.max(3, Math.min(11, this.zoom + e.deltaY * 0.004)) }, { passive: true })
    el.addEventListener('contextmenu', e => e.preventDefault())
  }

  /**
   * Touch events rather than pointer events or clicks: a finger on the stick must not stop the other hand from turning
   * the view, and iOS cancels pointers as soon as it takes two fingers for a pinch. Left part of the screen runs, the rest looks.
   */
  private touch(stick: HTMLElement) {
    const nub = stick.firstElementChild as HTMLElement, fingers = new Map<number, { run: boolean; x: number; y: number }>()
    const reset = () => { this.stick = { x: 0, y: 0 }; nub.style.transform = ''; stick.style.left = stick.style.top = stick.style.bottom = '' }
    this.letGo = () => { fingers.clear(); reset() }
    const drop = (id: number) => { if (fingers.get(id)?.run) reset(); fingers.delete(id) }
    const push = (f: { x: number; y: number }, t: Touch) => {
      const R = stick.clientWidth * 0.31, dx = t.clientX - f.x, dy = t.clientY - f.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / R)
      this.stick = d < 6 ? { x: 0, y: 0 } : { x: (dx / d) * k, y: (dy / d) * k }
      nub.style.transform = `translate(${(dx / d) * Math.min(d, R)}px, ${(dy / d) * Math.min(d, R)}px)`
    }
    const listen = (type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', fn: (e: TouchEvent) => void) => document.addEventListener(type, e => {
      if (!this.live) { for (const id of [...fingers.keys()]) drop(id); return }
      if ((e.target as Element).closest?.('button, a, input')) return
      if (e.cancelable) e.preventDefault()
      fn(e)
    }, { passive: false })
    listen('touchstart', e => {
      const down = new Set([...e.touches].map(t => t.identifier))
      for (const id of [...fingers.keys()]) if (!down.has(id)) drop(id)
      for (const t of e.changedTouches) {
        if (fingers.has(t.identifier)) continue
        const run = t.clientX < innerWidth * 0.42 && ![...fingers.values()].some(f => f.run)
        fingers.set(t.identifier, { run, x: t.clientX, y: t.clientY })
        if (!run) continue
        const r = stick.clientWidth / 2
        stick.hidden = false
        stick.style.left = `${Math.max(4, t.clientX - r)}px`; stick.style.top = `${Math.min(innerHeight - r * 2 - 4, t.clientY - r)}px`; stick.style.bottom = 'auto'
      }
    })
    listen('touchmove', e => {
      for (const t of e.changedTouches) {
        const f = fingers.get(t.identifier)
        if (!f) continue
        if (f.run) { push(f, t); continue }
        this.turn(t.clientX - f.x, t.clientY - f.y, 0.0068)
        f.x = t.clientX; f.y = t.clientY
      }
    })
    const lift = (e: TouchEvent) => { for (const t of e.changedTouches) drop(t.identifier) }
    listen('touchend', lift); listen('touchcancel', lift)
    document.addEventListener('gesturestart', e => { if (this.live) e.preventDefault() })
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
