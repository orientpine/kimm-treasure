import * as THREE from 'three'
import { campus, edgeDist, heightAt, type Building, type Pt, type WallStyle } from '../shared/campus'
import { board, FONT } from './gate'
import type { Textures } from './ground'
import { Mesher, rng, type RGB, type V3 } from './mesher'

type Mat = 'tile' | 'render' | 'metal' | 'glass' | 'frame' | 'panel'
type Style = { mat: Mat; wall: RGB; base: RGB; bay: number; win: [number, number]; sill: number; frame: RGB; every?: number; miss?: number; tall?: number; glass?: RGB; stripe?: RGB; bars?: number; clad?: boolean }
type Skin = Exclude<WallStyle, 'none'> | 'curtain'

const STYLES: Record<Exclude<Skin, 'curtain'>, Style> = {
  stone: { mat: 'tile', wall: [0.98, 0.96, 0.92], base: [0.9, 0.88, 0.84], bay: 3.9, win: [2.1, 2.05], sill: 0.95, frame: [0.05, 0.09, 0.1] },
  // the research buildings of 1998-99: white panels, pale violet bands, square green-tinted windows, taller ones at ground level
  panel: { mat: 'tile', wall: [1, 1, 1.01], base: [0.86, 0.86, 0.88], bay: 3, win: [2, 1.7], sill: 1.15, tall: 2.5, glass: [0.55, 1.3, 1.05], frame: [0.8, 0.82, 0.82], stripe: [0.66, 0.67, 0.83] },
  slab: { mat: 'tile', wall: [0.92, 0.93, 0.94], base: [0.92, 0.93, 0.94], bay: 1.7, win: [0.85, 2.6], sill: 0.75, miss: 5, glass: [0.55, 0.85, 1.25], frame: [0.3, 0.36, 0.44] },
  metal: { mat: 'metal', wall: [1.25, 1.28, 1.3], base: [0.55, 0.56, 0.57], bay: 4.6, win: [2.6, 1.1], sill: 2.1, frame: [0.7, 0.72, 0.74], every: 2 },
  // big test halls: pale horizontal panels, wide windows in two rows, ribbed bays and white downpipes
  lab: { mat: 'render', wall: [0.93, 0.94, 0.94], base: [0.86, 0.87, 0.87], bay: 9.2, win: [7, 1.9], sill: 1.9, glass: [0.8, 0.85, 0.85], frame: [0.88, 0.89, 0.89], bars: 7, clad: true },
  dorm: { mat: 'render', wall: [0.98, 0.92, 0.82], base: [0.4, 0.24, 0.13], bay: 3.2, win: [2.1, 1.6], sill: 0.95, glass: [0.6, 0.95, 1.1], frame: [0.82, 0.82, 0.8] },
  dark: { mat: 'render', wall: [0.42, 0.43, 0.45], base: [0.3, 0.3, 0.32], bay: 3.6, win: [2.8, 2.0], sill: 0.7, frame: [0.05, 0.05, 0.06] },
}
const ROOFS: Record<string, RGB> = {
  white: [0.62, 0.62, 0.6], beige: [0.42, 0.38, 0.33], olive: [0.1, 0.16, 0.12], mint: [0.3, 0.46, 0.22], blue: [0.08, 0.27, 0.48], teal: [0.12, 0.42, 0.33],
  solar: [0.42, 0.43, 0.44], dark: [0.24, 0.27, 0.32], green: [0.09, 0.3, 0.17], sky: [0.2, 0.46, 0.56], gray: [0.36, 0.38, 0.41],
}
const WHITE: RGB = [1, 1, 1]
const GROUPS: Record<string, string> = { S: '#d92027', L: '#3f9b35', R: '#1c3fae' }

const area = (p: Pt[]) => p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]; return n + a[0] * b[1] - b[0] * a[1] }, 0)
const norm = (p: Pt[]) => (area(p) > 0 ? p : [...p].reverse())
const sameSpot = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.4
const onEdge = (m: Pt, a: Pt, b: Pt) => sameSpot(m, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
/** Part of an outline where lo <= p.d <= hi. */
const strip = (poly: Pt[], d: Pt, lo: number, hi: number) => {
  for (const [sign, at] of [[1, lo], [-1, -hi]]) {
    const out: Pt[] = [], side = (p: Pt) => sign * (p[0] * d[0] + p[1] * d[1]) - at
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], a = side(p), b = side(q)
      if (a >= 0) out.push(p)
      if (a * b < 0) out.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)])
    })
    poly = out
  }
  return poly
}

class Chunk {
  m = Object.fromEntries((['tile', 'render', 'metal', 'glass', 'frame', 'panel'] as Mat[]).map(k => [k, new Mesher()])) as Record<Mat, Mesher>
}
type Sign = { x: number; y: number; z: number; yaw: number; w: number; code: string; old: string }

type Look = {
  wall?: RGB; base?: RGB; stripe?: RGB | null; ends?: RGB; every?: number
  /** 'v' cuts the outline into strips from its south side, 'u' from its west end: from, to (0..1), height, storeys, wall style, roof */
  cut?: { axis: 'u' | 'v'; parts: [number, number, number, number, Skin, string][] }
  /** outline corner where a stair tower rises over the roof */
  tower?: number
  vents?: number
  /** blue roof slab floating over the edge from corner a to corner b, with a glass corner at a */
  crown?: { a: number; b: number; hole?: boolean }
}
/** What sets each building apart, from the institute's 50-year history (2026), its opening notices, public street views and the roof colours seen from above. */
const LOOKS: Record<string, Look> = {
  R2: { wall: [0.97, 0.98, 0.98], base: [0.62, 0.63, 0.64], stripe: null },
  R3: { wall: [0.46, 0.46, 0.48], base: [0.2, 0.2, 0.22] }, R4: { wall: [0.8, 0.71, 0.56], ends: [0.5, 0.32, 0.19] },
  S1: { tower: 5 }, S2: { tower: 9, cut: { axis: 'v', parts: [[0, 0.38, 12.6, 3, 'panel', 'beige'], [0.38, 1, 9.6, 2, 'panel', 'olive']] }, vents: 6 },
  S3: { tower: 9, cut: { axis: 'v', parts: [[0, 0.3, 12.6, 3, 'panel', 'mint'], [0.3, 1, 10, 2, 'metal', 'olive']] }, vents: 7 },
  S4: { tower: 1, cut: { axis: 'v', parts: [[0, 0.36, 12.8, 3, 'slab', 'white'], [0.36, 1, 11, 2, 'metal', 'blue']] }, vents: 3 },
  S5: { tower: 0, cut: { axis: 'v', parts: [[0, 0.68, 12, 3, 'panel', 'olive'], [0.68, 1, 8.4, 2, 'metal', 'white']] } },
  S6: { tower: 2, cut: { axis: 'v', parts: [[0, 0.46, 12.6, 3, 'panel', 'green'], [0.46, 1, 10, 2, 'metal', 'gray']] }, vents: 6 },
  S7: { tower: 3, cut: { axis: 'v', parts: [[0, 0.5, 10, 2, 'metal', 'gray'], [0.5, 1, 12.6, 3, 'panel', 'green']] }, vents: 6 },
  S8: { tower: 7 },
  L1: { cut: { axis: 'u', parts: [[0, 0.46, 8, 2, 'panel', 'teal'], [0.46, 1, 12.6, 3, 'panel', 'green']] } },
  L2A: { crown: { a: 0, b: 3 } }, L2B: { crown: { a: 3, b: 2, hole: true } }, L2C: { crown: { a: 0, b: 4 } },
  L4: { cut: { axis: 'u', parts: [[0, 0.09, 6.5, 1, 'metal', 'blue'], [0.09, 1, 10.5, 2, 'panel', 'dark']] } },
  L5: { stripe: [0.5, 0.55, 0.62], cut: { axis: 'v', parts: [[0, 0.44, 20.5, 5, 'panel', 'solar'], [0.44, 1, 15, 3, 'panel', 'gray']] } },
}

export const buildCampus = (tex: Textures, sky: THREE.Texture, turn: number) => {
  const chunks = new Map<string, Chunk>()
  const chunkAt = (x: number, z: number) => {
    const key = `${Math.floor(x / 200)},${Math.floor(z / 200)}`
    let c = chunks.get(key)
    if (!c) chunks.set(key, (c = new Chunk()))
    return c
  }
  const signs: Sign[] = []
  const rand = rng(41)
  let look: Look = {}

  const wall = (c: Chunk, a: Pt, b: Pt, y0: number, low: number, h: number, floors: number, skin: Skin, door: number | null, plain: boolean) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (L < 0.05) return
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, n: V3 = [dz, 0, -dx]
    const at = (s: number, y: number, out = 0): V3 => [a[0] + dx * s + n[0] * out, y, a[1] + dz * s + n[2] * out]
    const face = (m: Mesher, s0: number, s1: number, y1: number, y2: number, col: RGB, out = 0) =>
      m.quad([at(s0, y1, out), at(s1, y1, out), at(s1, y2, out), at(s0, y2, out)], n, [[s0, y1], [s1, y1], [s1, y2], [s0, y2]], col)
    const hole = (s0: number, s1: number, y1: number, y2: number, deep: number, frame: RGB, bars: number, rail: boolean, tint: RGB = [1, 1, 1]) => {
      const f = c.m.frame, inner = at(0, 0, -deep), off: V3 = [inner[0] - a[0], 0, inner[2] - a[1]]
      const inn = (p: V3): V3 => [p[0] + off[0], p[1], p[2] + off[2]]
      const A = at(s0, y1), B = at(s1, y1), C = at(s1, y2), D = at(s0, y2), uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
      const lip: RGB = [0.62, 0.62, 0.6]
      f.quad([A, B, inn(B), inn(A)], [0, 1, 0], uv, lip); f.quad([D, C, inn(C), inn(D)], [0, -1, 0], uv, lip)
      f.quad([A, D, inn(D), inn(A)], [dx, 0, dz], uv, lip); f.quad([B, C, inn(C), inn(B)], [-dx, 0, -dz], uv, lip)
      const t = 0.55 + rand() * 0.6, g: RGB = rand() < 0.1 ? [2.2, 2.3, 2.2] : [t * tint[0], t * 1.02 * tint[1], t * tint[2]]
      const j1 = (rand() - 0.5) * 0.05, j2 = (rand() - 0.5) * 0.05, gl = Math.hypot(n[0] + dx * j1, j2, n[2] + dz * j1)
      c.m.glass.quad([at(s0, y1, -deep), at(s1, y1, -deep), at(s1, y2, -deep), at(s0, y2, -deep)], [(n[0] + dx * j1) / gl, j2 / gl, (n[2] + dz * j1) / gl], [[0, 0], [1, 0], [1, 1], [0, 1]], g)
      const o = -deep + 0.05
      for (let i = 0; i <= bars; i++) { const s = s0 + ((s1 - s0) * i) / bars; face(f, Math.max(s0, s - 0.04), Math.min(s1, s + 0.04), y1, y2, frame, o) }
      face(f, s0, s1, y1, y1 + 0.07, frame, o); face(f, s0, s1, y2 - 0.07, y2, frame, o)
      if (rail) face(f, s0, s1, y1 + (y2 - y1) * 0.62, y1 + (y2 - y1) * 0.62 + 0.06, frame, o)
    }
    if (skin === 'curtain') {
      const nBay = Math.max(1, Math.round(L / 1.5)), rows = Math.max(1, Math.round(h / 1.7))
      face(c.m.glass, 0, L, y0, y0 + h, [0.75, 0.95, 0.9], 0)
      for (let i = 0; i <= nBay; i++) { const s = (L * i) / nBay; face(c.m.frame, Math.max(0, s - 0.04), Math.min(L, s + 0.04), y0, y0 + h, [0.09, 0.12, 0.13], 0.04) }
      for (let j = 0; j <= rows; j++) { const y = y0 + (h * j) / rows; face(c.m.frame, 0, L, y - 0.04, y + 0.04, [0.09, 0.12, 0.13], 0.045) }
      return
    }
    const st = { ...STYLES[skin], ...(skin !== 'metal' && look.wall && { wall: look.wall }), ...(look.base && { base: look.base }), ...(look.every && { every: look.every }), ...(look.stripe !== undefined && { stripe: look.stripe ?? undefined }), ...(look.ends && L < 13 && { wall: look.ends }) }, m = c.m[st.mat], fh = h / floors, top = y0 + h
    if (low < y0) face(c.m.render, 0, L, low, y0, [0.5, 0.49, 0.47])
    const bays = Math.max(0, Math.floor((L - 0.8) / st.bay))
    if (plain || !bays) { face(c.m.render, 0, L, y0, y0 + 0.9, st.base, 0.03); face(m, 0, L, y0, top + 0.8, st.wall); return }
    const pad = (L - bays * st.bay) / 2
    if (pad > 0) { face(m, 0, pad, y0, top, st.wall); face(m, L - pad, L, y0, top, st.wall) }
    face(m, 0, L, top, top + 0.8, st.wall)
    face(c.m.frame, 0, L, top + 0.72, top + 0.84, [0.72, 0.72, 0.7], 0.05)
    if (st.stripe) for (let j = 1; j <= floors; j++) face(c.m.frame, 0, L, y0 + j * fh - (j === floors ? 0.75 : 0.2), y0 + j * fh + (j === floors ? -0.35 : 0.12), st.stripe, 0.025)
    if (st.clad) {
      for (let y = y0 + 1; y < top; y += 0.95) face(c.m.frame, 0, L, y, y + 0.035, [0.6, 0.62, 0.63], 0.02)
      for (let i = 0; i <= bays; i++) { const p = at(Math.max(0.2, Math.min(L - 0.2, pad + i * st.bay)), 0, 0.14); c.m.frame.box(p[0], y0, p[2], 0.2, h, 0.2, Math.atan2(n[0], n[2]), [0.9, 0.91, 0.91]) }
    }
    const doorBay = door === null ? -1 : Math.max(0, Math.min(bays - 1, Math.floor((door * L - pad) / st.bay)))
    for (let j = 0; j < floors; j++) for (let i = 0; i < bays; i++) {
      const s0 = pad + i * st.bay, s1 = s0 + st.bay, y1 = y0 + j * fh, y2 = y1 + fh
      const wallC = j === 0 && (skin === 'dorm' || look.base) ? st.base : st.wall
      const isDoor = j === 0 && i === doorBay
      if (st.clad && !isDoor && i % 3 === 1) { if (!j) { face(c.m.metal, s0 + 0.3, s1 - 0.3, y0, top, [0.62, 0.64, 0.67], 0.05); face(m, s0, s1, y0, top, st.wall) } continue }
      const shutter = !isDoor && skin === 'metal' && j === 0 && (i * 7 + Math.floor(L)) % 5 === 2 && fh > 3
      if (!isDoor && !shutter && ((st.every && (i + j) % st.every) || (st.miss && (i * 3 + j * 2) % st.miss === 0))) { face(m, s0, s1, y1, y2, wallC); continue }
      const w = isDoor ? Math.min(st.bay - 0.3, 3) : shutter ? 3.6 : st.win[0], ph = isDoor ? Math.min(fh - 0.4, 2.7) : shutter ? Math.min(fh - 0.5, 3.4) : Math.min(j === 0 && st.tall ? st.tall : st.win[1], fh - 0.9)
      const lowY = isDoor || shutter ? y1 : y1 + Math.min(j === 0 && st.tall ? 0.5 : st.sill, fh - ph - 0.35), a0 = s0 + (st.bay - w) / 2, a1 = a0 + w
      face(m, s0, a0, y1, y2, wallC); face(m, a1, s1, y1, y2, wallC)
      if (lowY > y1) face(m, a0, a1, y1, lowY, wallC)
      face(m, a0, a1, lowY + ph, y2, wallC)
      if (shutter) { face(c.m.metal, a0, a1, lowY, lowY + ph, [0.75, 0.8, 0.88], -0.15); continue }
      hole(a0, a1, lowY, lowY + ph, isDoor ? 0.6 : 0.36, st.frame, isDoor ? 4 : st.bars ?? (w < 1.2 ? 1 : 2), !isDoor, st.glass)
      if (skin === 'metal' || isDoor) continue
      face(c.m.frame, a0 - 0.08, a1 + 0.08, lowY - 0.09, lowY, [0.8, 0.8, 0.78], 0.05)
    }
    if (doorBay >= 0) {
      const s = pad + (doorBay + 0.5) * st.bay, p = at(s, y0 + Math.min(fh - 0.3, 3), 1.1), yaw = Math.atan2(n[0], n[2])
      c.m.frame.box(p[0], p[1], p[2], 4.4, 0.28, 2.4, yaw, [0.32, 0.34, 0.37])
      for (const o of [-1.95, 1.95]) { const q = at(s + o, y0 - 0.6, 2.05); c.m.frame.box(q[0], q[1], q[2], 0.16, p[1] - y0 + 0.6, 0.16, yaw, [0.55, 0.57, 0.6]) }
      const step = at(s, y0 - 0.8, 1.2)
      c.m.render.box(step[0], step[1], step[2], 4.6, 0.86, 2.6, yaw, [0.7, 0.69, 0.66])
    }
  }

  const roofTop = (c: Chunk, poly: Pt[], y: number, roof: string, skin: Skin) => {
    const col = ROOFS[roof] ?? ROOFS.white
    c.m[skin === 'metal' ? 'metal' : 'render'].flat(poly, y, skin === 'metal' ? [col[0] * 1.3, col[1] * 1.3, col[2] * 1.3] : col)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (L < 0.3 || skin === 'curtain') continue
      const nx = ((b[1] - a[1]) / L) * 0.3, nz = (-(b[0] - a[0]) / L) * 0.3
      c.m.render.quad([[a[0] - nx, y, a[1] - nz], [b[0] - nx, y, b[1] - nz], [b[0] - nx, y + 0.8, b[1] - nz], [a[0] - nx, y + 0.8, a[1] - nz]], [-nx / 0.3, 0, -nz / 0.3], [[0, 0], [L, 0], [L, 1], [0, 1]], [0.75, 0.74, 0.7])
      c.m.render.quad([[a[0], y + 0.8, a[1]], [b[0], y + 0.8, b[1]], [b[0] - nx, y + 0.8, b[1] - nz], [a[0] - nx, y + 0.8, a[1] - nz]], [0, 1, 0], [[0, 0], [L, 0], [L, 1], [0, 1]], [0.8, 0.79, 0.76])
    }
    const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]), inside = (x: number, z: number, r: number) => {
      const test = (px: number, pz: number) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[i], [bx, bz] = poly[j]; if (az > pz !== bz > pz && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) hit = !hit } return hit }
      return test(x - r, z - r) && test(x + r, z - r) && test(x + r, z + r) && test(x - r, z + r) && test(x, z)
    }
    let best = 0, yaw = 0
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) } }
    const cs = Math.cos(yaw), sn = Math.sin(yaw), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
    if (skin === 'curtain' || skin === 'metal') return
    if (roof === 'solar') {
      for (let i = -14; i <= 14; i++) for (let j = -14; j <= 14; j++) {
        const lx = i * 4.3, lz = j * 3, x = cx + lx * cs + lz * sn, z = cz - lx * sn + lz * cs
        if (!inside(x, z, 2.6)) continue
        const p = (ax: number, h: number, az: number): V3 => [x + ax * cs + az * sn, y + h, z - ax * sn + az * cs]
        c.m.panel.quad([p(-2, 0.5, 1.1), p(2, 0.5, 1.1), p(2, 1.35, -1.1), p(-2, 1.35, -1.1)], [sn * 0.36, 0.93, cs * 0.36], [[0, 0], [4, 0], [4, 2], [0, 2]], WHITE)
      }
      return
    }
    for (let k = 0, put = 0; k < 40 && put < 5; k++) {
      const x = Math.min(...xs) + rand() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + rand() * (Math.max(...zs) - Math.min(...zs))
      if (!inside(x, z, 3.2)) continue
      if (put++ === 0) c.m.render.box(x, y, z, 5, 2.9, 4, yaw, [0.9, 0.89, 0.85])
      else c.m.frame.box(x, y, z, 1.6 + rand() * 1.4, 1.2 + rand() * 0.8, 1.3, yaw, [0.68, 0.7, 0.71])
    }
  }

  const solid = (raw: Pt[], h: number, floors: number, skin: Skin, roof: string, door: Pt | null, others: Pt[][] = [], y0?: number, blank: (mid: Pt) => boolean = () => false) => {
    const poly = norm(raw), hs = poly.map(p => heightAt(...p))
    const ground = y0 ?? (door ? heightAt(...door) : hs.reduce((a, b) => a + b) / hs.length)
    const cx = poly.reduce((n, p) => n + p[0], 0) / poly.length, cz = poly.reduce((n, p) => n + p[1], 0) / poly.length
    const c = chunkAt(cx, cz)
    let di = -1, dt = 0, dd = Infinity
    if (door) for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ez = b[1] - a[1], L2 = ex * ex + ez * ez
      if (L2 < 25) continue
      const t = Math.max(0.05, Math.min(0.95, ((door[0] - a[0]) * ex + (door[1] - a[1]) * ez) / L2)), d = Math.hypot(door[0] - a[0] - ex * t, door[1] - a[1] - ez * t)
      if (d < dd) { dd = d; di = i; dt = t }
    }
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const shared = others.some(o => o.some((p, k) => { const q = o[(k + 1) % o.length]; return sameSpot(mid, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]) }))
      wall(c, a, b, ground, Math.min(...hs) - 1, h, floors, skin, i === di ? dt : null, shared || blank(mid))
    }
    roofTop(c, poly, ground + h, roof, skin)
    return { ground, poly, di, dt }
  }

  const label = (b: Building, poly: Pt[], ground: number, di: number, dt: number) => {
    const edges = poly.map((a, i) => { const e = poly[(i + 1) % poly.length]; return { a, e, L: Math.hypot(e[0] - a[0], e[1] - a[1]), i } })
    const put = (k: (typeof edges)[number], t: number, y: number, w: number) => {
      const nx = (k.e[1] - k.a[1]) / k.L, nz = -(k.e[0] - k.a[0]) / k.L
      signs.push({ x: k.a[0] + (k.e[0] - k.a[0]) * t + nx * 0.16, y, z: k.a[1] + (k.e[1] - k.a[1]) * t + nz * 0.16, yaw: Math.atan2(nx, nz), w, code: b.code, old: b.old })
    }
    if (di >= 0) put(edges[di], Math.min(0.92, dt + 4.2 / edges[di].L), ground + 2.1, 1.7)
    const w = Math.min(3.4, b.h * 0.3)
    for (const k of [...edges].sort((p, q) => q.L - p.L).slice(0, 3)) if (k.L > w + 1.5) put(k, k.L > 24 ? 0.12 : 0.5, ground + b.h - w * 0.32, w)
  }

  /** A frame along an edge: s metres from a towards b, out metres in front of the wall. */
  const along = (a: Pt, b: Pt) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L
    return { L, n: [dz, 0, -dx] as V3, yaw: Math.atan2(dz, -dx), at: (s: number, y: number, out = 0): V3 => [a[0] + dx * s + dz * out, y, a[1] + dz * s - dx * out] }
  }
  const boards = new THREE.Group()

  for (const b of [...campus.buildings, ...campus.neighbours]) {
    if (b.style === 'none') continue
    look = LOOKS[b.code] ?? {}
    if (b.code === 'R1') { headquarters(b); continue }
    if (b.code === 'R2') { mechatronics(b); continue }
    if (b.code === 'L3') { factory(b); continue }
    const p = b.poly, y = b.door ? heightAt(...b.door) : undefined
    if (b.code === 'R4') {
      solid([p[19], p[20], p[10], p[11]], b.h - 1.5, 5, 'curtain', 'gray', null, [], y)
      solid([p[11], p[12], p[13], p[14], p[15], p[16], p[17], p[18], p[19]], b.h, 5, 'dorm', 'white', null, [], y, m => onEdge(m, p[19], p[11]))
      const r = solid([...p.slice(0, 11), p[20], p[21]], b.h, 5, 'dorm', 'white', null, [], y, m => onEdge(m, p[10], p[20]))
      label(b, r.poly, r.ground, -1, 0)
      const w = solid([p[17], p[18], p[19], p[16]], 0.1, 1, 'dorm', 'white', b.door!, [], y)
      label(b, w.poly, w.ground, w.di, w.dt)
      continue
    }
    if (b.code === 'R3') {
      const main = solid(p, b.h, 4, 'dorm', 'white', null, [], y)
      look = { wall: [0.36, 0.09, 0.07], base: [0.3, 0.08, 0.06] }
      const f = along(p[12], p[11]), side = f.n[0] * (p[4][0] - p[12][0]) + f.n[2] * (p[4][1] - p[12][1]) > 0 ? -1 : 1
      const r = solid([[0.6, 0.5], [f.L - 0.6, 0.5], [f.L - 0.6, -8], [0.6, -8]].map(([s, o]): Pt => { const q = f.at(s, 0, o * side); return [q[0], q[2]] }), b.h + 1.6, 4, 'dorm', 'white', b.door!, [], y)
      label(b, main.poly, main.ground, -1, 0)
      label(b, r.poly, r.ground, r.di, r.dt)
      continue
    }
    const twins = campus.buildings.filter(o => o !== b && (o.code === 'S6' || o.code === 'S7') && (b.code === 'S6' || b.code === 'S7')).map(o => o.poly)
    if (!look.cut) {
      const r = solid(p, b.h, b.floors, b.style, b.roof, b.door ?? null, twins, y)
      if (b.code) label(b, r.poly, r.ground, r.di, r.dt)
    } else {
      let L = 0, d: Pt = [1, 0]
      p.forEach((a, i) => { const e = p[(i + 1) % p.length], l = Math.hypot(e[0] - a[0], e[1] - a[1]); if (l > L) { L = l; d = [(e[0] - a[0]) / l, (e[1] - a[1]) / l] } })
      if (d[0] < 0) d = [-d[0], -d[1]]
      if (look.cut.axis === 'v') d = [d[1], -d[0]]
      const at = p.map(q => q[0] * d[0] + q[1] * d[1]), lo = Math.min(...at), span = Math.max(...at) - lo
      const pieces = look.cut.parts.map(([v0, v1, ...rest]) => ({ poly: strip(p, d, lo + v0 * span - (v0 ? 0 : 1), lo + v1 * span + (v1 < 1 ? 0 : 1)), rest }))
      const near = pieces.reduce((m, q) => (edgeDist(...b.door!, q.poly) < edgeDist(...b.door!, m.poly) - 0.2 ? q : m))
      const tall = pieces.reduce((m, q) => (q.rest[0] > m.rest[0] ? q : m))
      for (const q of pieces) {
        const [h, floors, style, roof] = q.rest, r = solid(q.poly, h, floors, style, roof, q === near ? b.door! : null, twins, y, m => edgeDist(...m, p) > 0.3)
        if (q === near || q === tall) label({ ...b, h }, r.poly, r.ground, r.di, r.dt)
      }
    }
    const h = look.cut ? Math.max(...look.cut.parts.map(q => q[2])) : b.h
    if (b.code === 'S8-1') {
      const f = along(p[8], p[7]), side = f.n[0] * (p[0][0] - p[8][0]) + f.n[2] * (p[0][1] - p[8][1]) > 0 ? -1 : 1, sign = board(4.6, 1.5, (g, W, H) => { g.fillStyle = '#c9d0d4'; g.fillRect(0, 0, W, H); g.fillStyle = '#f4f6f6'; g.fillRect(0, H * 0.62, W, H * 0.38); g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `800 ${H * 0.44}px ${FONT}`; g.fillText('시험장', W / 2, H * 0.48); g.fillStyle = '#22272c'; g.font = `700 ${H * 0.2}px ${FONT}`; g.fillText('한국기계연구원', W / 2, H * 0.88) })
      sign.position.set(...f.at(f.L / 2, y! + 7, 0.12 * side)); sign.rotation.y = Math.atan2(f.n[0] * side, f.n[2] * side); boards.add(sign)
    }
    if (look.tower !== undefined) stair(p, look.tower, y!, h)
    if (look.vents) vent(look.cut ? strip(p, [0, 1], -1e4, 1e4) : p, y!, look.cut!.parts.reduce((m, q) => (q[3] < m[3] ? q : m))[2], look.vents)
    if (look.crown) crown(p, y!, b.h, look.crown)
  }

  /** Stair tower standing out of the roof by an outline corner, with a slot window. */
  function stair(p: Pt[], k: number, y: number, h: number) {
    const q = p[k], a = p[(k + p.length - 1) % p.length], e = p[(k + 1) % p.length], unit = (v: Pt): Pt => { const l = Math.hypot(v[0] - q[0], v[1] - q[1]); return [(v[0] - q[0]) / l, (v[1] - q[1]) / l] }
    const u = unit(a), v = unit(e), x = q[0] + (u[0] + v[0]) * 2.1, z = q[1] + (u[1] + v[1]) * 2.1, c = chunkAt(x, z), yaw = Math.atan2(-u[1], u[0]), st = STYLES.panel
    c.m.tile.box(x, y - 1, z, 4.6, h + 4, 4.6, yaw, st.wall)
    c.m.glass.box(x, y + 1.2, z, 4.7, h - 0.5, 0.9, yaw, [0.55, 1.2, 1]); c.m.glass.box(x, y + 1.2, z, 0.9, h - 0.5, 4.7, yaw, [0.55, 1.2, 1])
    for (let j = 1; j <= 3; j++) c.m.frame.box(x, y + (h / 3) * j - 0.2, z, 4.72, 0.34, 4.72, yaw, st.stripe!)
  }

  /** Round roof ventilators in a row over the hall. */
  function vent(p: Pt[], y: number, h: number, n: number) {
    const cx = p.reduce((m, q) => m + q[0], 0) / p.length, cz = p.reduce((m, q) => m + q[1], 0) / p.length, c = chunkAt(cx, cz)
    let L = 0, d: Pt = [1, 0]
    p.forEach((a, i) => { const e = p[(i + 1) % p.length], l = Math.hypot(e[0] - a[0], e[1] - a[1]); if (l > L) { L = l; d = [(e[0] - a[0]) / l, (e[1] - a[1]) / l] } })
    if (d[0] < 0) d = [-d[0], -d[1]]
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n - 0.5) * L * 0.8, x = cx + d[0] * s + d[1] * 5, z = cz + d[1] * s - d[0] * 5; c.m.frame.drum(x, z, y + h, y + h + 1.1, 0.35, 0.35, 8, [0.75, 0.76, 0.76]); c.m.frame.drum(x, z, y + h + 1.1, y + h + 1.7, 0.75, 0.2, 10, [0.8, 0.81, 0.8]) }
  }

  /** The L2 buildings: a blue roof slab over one end, standing clear of the roof, and a blue glass corner beneath it. */
  function crown(p: Pt[], y: number, h: number, k: { a: number; b: number; hole?: boolean }) {
    const flip = area(p) > 0 === (k.b === (k.a + 1) % p.length), f = along(p[k.a], p[k.b]), out = flip ? 1 : -1, c = chunkAt(...p[k.a]), blue: RGB = [0.16, 0.3, 0.46]
    const P = (s: number, inn: number): Pt => { const q = f.at(s, 0, -inn * out); return [q[0], q[2]] }
    const lo = y + h + 3.4, hi = lo + 0.5, ring = [P(-1.8, -1.8), P(f.L + 1.2, -1.8), P(f.L + 1.2, 8.5), P(-1.8, 8.5)]
    const eye = k.hole ? [Array.from({ length: 24 }, (_, i): Pt => P(f.L - 5 + Math.cos((i / 24) * Math.PI * 2) * 2.4, 3.2 + Math.sin((i / 24) * Math.PI * 2) * 2.4))] : []
    c.m.frame.flat(ring, hi, blue, 1, eye); c.m.frame.flat(ring, lo, [0.4, 0.45, 0.5], -1, eye)
    ring.forEach((a, i) => { const e = ring[(i + 1) % 4], L = Math.hypot(e[0] - a[0], e[1] - a[1]), s = area(ring) > 0 ? 1 : -1; c.m.frame.quad([[a[0], lo, a[1]], [e[0], lo, e[1]], [e[0], hi, e[1]], [a[0], hi, a[1]]], [((e[1] - a[1]) / L) * s, 0, (-(e[0] - a[0]) / L) * s], [[0, 0], [1, 0], [1, 1], [0, 1]], blue) })
    for (const s of [f.L * 0.5, f.L * 0.78, f.L - 0.8]) for (const inn of [0.8, 7]) { const q = P(s, inn); c.m.frame.box(q[0], y + h, q[1], 0.35, 3.4, 0.35, f.yaw, [0.72, 0.74, 0.76]) }
    solid([P(-0.3, -0.3), P(7.5, -0.3), P(7.5, 7.5), P(-0.3, 7.5)], h + 3.35, 5, 'curtain', 'gray', null, [], y)
  }

  /** L3, opened in 2024: a white five-storey block, a charcoal stair tower beside a recess of dark balconies, and grey laboratory storeys that step back. */
  function factory(b: Building) {
    const [S, E, , w] = b.poly, y = heightAt(...b.door!), f = along(S, E), D = Math.hypot(w[0] - S[0], w[1] - S[1]), out = f.n[0] * (w[0] - S[0]) + f.n[2] * (w[1] - S[1]) > 0 ? -1 : 1
    const P = (s: number, inn: number): Pt => { const q = f.at(s, 0, -inn * out); return [q[0], q[2]] }, c = chunkAt(...P(20, 15))
    const block = (s0: number, s1: number, i0: number, i1: number, h: number, floors: number, roof: string, door: Pt | null, l: Look, base = y) => { look = l; return solid([P(s0, i0), P(s1, i0), P(s1, i1), P(s0, i1)], h, floors, 'panel', roof, door, [], base) }
    const white: Look = { stripe: null, base: [0.62, 0.6, 0.62] }, grey: Look = { wall: [0.66, 0.67, 0.69], stripe: null, base: [0.6, 0.6, 0.62] }
    const main = block(0, 19.5, 0, D, 21, 5, 'solar', b.door!, white)
    block(19.5, f.L, 13, D, 17.5, 4, 'solar', null, grey); block(f.L - 5.5, f.L, 0, 13, 17.5, 4, 'gray', null, grey)
    block(19.5, f.L - 5.5, 1.6, 13, 5, 1, 'gray', null, grey); block(26.5, f.L - 5.5, 0, 13, 8.6, 2, 'white', null, { stripe: null }, y + 5)
    const box = (m: Mesher, s: number, inn: number, wd: number, dp: number, lo: number, hi: number, col: RGB) => { const q = P(s, inn); m.box(q[0], y + lo, q[1], wd, hi - lo, dp, f.yaw, col) }
    box(c.m.render, 24.8, 1.6, 3.4, 4.4, -1, 23, [0.27, 0.27, 0.31]); box(c.m.render, 21.3, 4, 3.6, 3, 3.6, 18.6, [0.32, 0.32, 0.35])
    for (let j = 1; j < 5; j++) { box(c.m.frame, 21.3, 2.2, 3.6, 1.6, 3.4 * j + 0.9, 3.4 * j + 1.05, [0.7, 0.7, 0.72]); box(c.m.frame, 21.3, 1.5, 3.6, 0.08, 3.4 * j + 1.05, 3.4 * j + 2, [0.12, 0.12, 0.14]) }
    for (let j = 0; j < 6; j++) box(c.m.glass, 24.8, -0.55, 0.9, 0.16, 2.8 + j * 3.3, 3.8 + j * 3.3, [0.5, 0.8, 1.1])
    for (const s of [6, 13]) box(c.m.metal, s, -0.02, 5.4, 0.12, 0, 4.1, [0.62, 0.64, 0.67])
    box(c.m.frame, 9.75, -0.5, 20, 1.2, 4.35, 4.75, [0.2, 0.21, 0.23]); box(c.m.panel, 9.75, -0.12, 17.5, 0.12, 17.6, 20.8, WHITE)
    box(c.m.render, 14, D - 4, 8, 5, 21, 24, [0.9, 0.9, 0.9])
    look = {}
    label({ ...b, h: 17 }, main.poly, main.ground, main.di, main.dt)
  }

  /** R2 after street views of September 2026: white panel wing, a flat white frame floating over the roof with a round opening at the gate end, a brown screen and a blue glass strip. */
  function mechatronics(b: Building) {
    const p = b.poly, y = heightAt(...b.door!), h = b.h, white: RGB = [1, 1.01, 1.01]
    const wing = solid([p[0], p[1], p[2], p[13], p[14], p[15]], h, 3, 'panel', 'gray', null, [], y, m => onEdge(m, p[0], p[1]) || onEdge(m, p[15], p[0]))
    look = { wall: [0.47, 0.44, 0.41], stripe: null, every: 5 }
    const main = solid([p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10], p[11], p[12], p[13]], h - 2.5, 3, 'panel', 'gray', b.door!, [], y)
    label(b, main.poly, main.ground, main.di, main.dt)
    const c = chunkAt((p[0][0] + p[15][0]) / 2, (p[0][1] + p[15][1]) / 2), f = along(p[0], p[15]), g = along(p[1], p[0])
    // metres run from the gate end; the wall itself was left blank so that the pieces can sit on it
    const slab = (m: Mesher, s0: number, s1: number, y0: number, y1: number, out: number, col: RGB) => { const q = f.at((s0 + s1) / 2, y0, out / 2); m.box(q[0], y0, q[2], s1 - s0, y1 - y0, out, f.yaw, col) }
    slab(c.m.tile, -0.6, 6.4, y - 3, y + h + 5, 0.9, white)
    { const q = g.at(g.L / 2, y - 3, 0.25); c.m.tile.box(q[0], y - 3, q[2], g.L, h + 5, 0.6, g.yaw, white) }
    slab(c.m.metal, 6.4, 24.6, y + 4.6, y + h, 0.35, [0.72, 0.75, 0.78])
    slab(c.m.frame, 9.5, 20, y + 5.4, y + 13, 0.6, [0.2, 0.13, 0.1])
    for (let k = 0; k < 19; k++) slab(c.m.frame, 9.5, 20, y + 5.5 + k * 0.4, y + 5.62 + k * 0.4, 0.72, [0.3, 0.2, 0.15])
    slab(c.m.glass, 20.6, 24, y + 1, y + h + 0.6, 0.8, [0.75, 1.15, 1.6])
    for (let k = 0; k <= 9; k++) slab(c.m.frame, 20.6, 24, y + 1 + k * 1.76, y + 1.1 + k * 1.76, 0.86, [0.5, 0.55, 0.6])
    for (let j = 0; j < 3; j++) {
      const w0 = y + 1.4 + j * (h / 3)
      slab(c.m.glass, 25.2, f.L - 1.2, w0, w0 + 2, 0.12, [0.6, 0.72, 0.8])
      for (let v = 25.2; v < f.L - 1; v += 1.6) slab(c.m.frame, v, v + 0.08, w0, w0 + 2, 0.2, [0.75, 0.76, 0.77])
      slab(c.m.tile, 24.6, f.L, w0 + 2.6, w0 + 2.95, 0.6, white)
    }
    // floating frame: front strip with the opening and slots, then the two returns
    const lo = y + h + 4.2, hi = lo + 0.85, F = (v: number, inn: number): Pt => { const q = f.at(v, 0, 1.8 - inn); return [q[0], q[2]] }
    const outer = [F(-0.8, 0), F(f.L + 0.8, 0), F(f.L + 0.8, 14), F(f.L - 3, 14), F(f.L - 3, 7), F(-0.8, 7)]
    const eye = Array.from({ length: 28 }, (_, i): Pt => F(4.2 + Math.cos((i / 28) * Math.PI * 2) * 2.3, 3.5 + Math.sin((i / 28) * Math.PI * 2) * 2.3))
    const slots = [0, 1, 2, 3].map((k): Pt[] => [F(16 + k * 2.4, 1.6), F(17.6 + k * 2.4, 1.6), F(17.6 + k * 2.4, 5.6), F(16 + k * 2.4, 5.6)])
    c.m.tile.flat(outer, hi, white, 1, [eye, ...slots]); c.m.tile.flat(outer, lo, [0.75, 0.76, 0.77], -1, [eye, ...slots])
    const rim = (ring: Pt[], inward: boolean) => ring.forEach((a, i) => {
      const e = ring[(i + 1) % ring.length], L = Math.hypot(e[0] - a[0], e[1] - a[1]), k = (area(ring) > 0) === inward ? -1 : 1
      c.m.tile.quad([[a[0], lo, a[1]], [e[0], lo, e[1]], [e[0], hi, e[1]], [a[0], hi, a[1]]], [((e[1] - a[1]) / L) * k, 0, (-(e[0] - a[0]) / L) * k], [[0, 0], [L, 0], [L, 1], [0, 1]], white)
    })
    rim(outer, false); for (const q of [eye, ...slots]) rim(q, true)
    for (const v of [14, 22, 31, 40, f.L - 1.5]) for (const inn of [1.6, 6.2]) { const q = F(v, inn); c.m.tile.box(q[0], y + h, q[1], 0.6, 4.3, 0.6, f.yaw, white) }
    label(b, wing.poly, wing.ground, -1, 0)
  }

  /** R1 follows the public photographs: two stone wings, a round stone lobby between them and glass links. */
  function headquarters(b: Building) {
    const p = b.poly, pick = (...i: number[]) => i.map(k => p[k]), y = heightAt(...b.door!)
    const north = solid(pick(0, 1, 2, 39, 40, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56), 17, 4, 'stone', 'white', null, [], y, m => onEdge(m, p[0], p[1]))
    solid(pick(40, 41, 42, 43, 44, 45, 46), 9, 2, 'stone', 'beige', null, [], y)
    const south = solid([p[15], p[16], p[17], p[18], p[19], p[31], p[14]], 17, 4, 'stone', 'white', null, [], y, m => onEdge(m, p[15], p[16]))
    solid([p[20], p[21], p[22], p[23], p[24], p[25], p[26], p[27], p[28], p[29], p[30], p[31]], 6.5, 2, 'panel', 'olive', null, [], y)
    solid([p[2], p[39], p[38], p[37], p[36], p[35], p[34], p[33], p[32], p[31], p[14], p[13], p[12], p[3]], 10.5, 3, 'curtain', 'gray', null, [], y)
    const c = chunkAt(0, 79), cx = -0.2, cz = 79, R = 9.35, N = 44, h = 12.8
    const ring = Array.from({ length: N }, (_, i): Pt => [cx + Math.cos((i / N) * Math.PI * 2) * R, cz + Math.sin((i / N) * Math.PI * 2) * R])
    const front = Math.PI - 0.12
    for (let i = 0; i < N; i++) {
      const a = ring[i], e = ring[(i + 1) % N], mid = ((i + 0.5) / N) * Math.PI * 2, off = Math.abs(mid - front), L = Math.hypot(e[0] - a[0], e[1] - a[1])
      const n: V3 = [Math.cos(mid), 0, Math.sin(mid)]
      const q = (m: Mat, y1: number, y2: number, col: RGB, out = 0) => c.m[m].quad([[a[0] + n[0] * out, y1, a[1] + n[2] * out], [e[0] + n[0] * out, y1, e[1] + n[2] * out], [e[0] + n[0] * out, y2, e[1] + n[2] * out], [a[0] + n[0] * out, y2, a[1] + n[2] * out]], n, [[i * L, y1], [(i + 1) * L, y1], [(i + 1) * L, y2], [i * L, y2]], col)
      const stone = STYLES.stone.wall
      q('tile', y - 2, y, [0.6, 0.59, 0.57])
      if (off < 0.36) { q('glass', y, y + 3.6, [0.9, 1, 1], -0.3); q('tile', y + 3.6, y + 5.2, stone); q('glass', y + 5.2, y + 9.2, [0.8, 1, 1], -0.25); q('tile', y + 9.2, y + h, stone) }
      else if (off < 0.75) { q('tile', y, y + 0.4, stone); q('glass', y + 0.4, y + 3.2, [0.6, 0.7, 0.7], -0.2); q('tile', y + 3.2, y + h, stone) }
      else q('tile', y, y + h, stone)
      if (off < 0.36) for (const yy of [y + 5.2, y + 6.5, y + 7.8, y + 9.1]) q('frame', yy, yy + 0.09, [0.06, 0.1, 0.11], -0.15)
      q('frame', y + h - 0.5, y + h - 0.36, [0.6, 0.6, 0.58], 0.12)
      if (off < 0.36 && i % 2) { const px = a[0] - n[0] * 0.2, pz = a[1] - n[2] * 0.2; c.m.frame.box(px, y, pz, 0.09, 9.2, 0.09, -mid, [0.06, 0.1, 0.11]) }
    }
    c.m.render.flat(ring, y + h - 0.6, [0.18, 0.36, 0.33])
    for (let i = 0; i < 26; i++) { const t = (i / 26) * Math.PI * 2; c.m.tile.box(cx + Math.cos(t) * (R - 0.2), y + h, cz + Math.sin(t) * (R - 0.2), 0.45, 0.42, 1.3, -t, STYLES.stone.wall) }
    c.m.render.drum(cx, cz, y + h - 0.6, y + h + 1, 2.1, 2.1, 20, [0.6, 0.62, 0.62]); c.m.frame.drum(cx, cz, y + h + 1, y + h + 2.7, 2.3, 0, 20, [0.42, 0.5, 0.52])
    // balconies stacked on the west ends, plant on the roofs, the roof sign over the court
    for (const [a, b2, t] of [[p[0], p[1], 0.62], [p[15], p[16], 0.42]] as [Pt, Pt, number][]) {
      const e = along(b2, a), mid = e.L * (1 - t)
      for (let j = 1; j < 4; j++) {
        const fy = y + j * 4.25, d = e.at(mid, 0, 0.02), q = e.at(mid, 0, 0.75)
        c.m.frame.box(d[0], fy + 0.05, d[2], 1.7, 2.3, 0.08, e.yaw, [0.05, 0.08, 0.09]); c.m.tile.box(q[0], fy - 0.35, q[2], 4.6, 0.35, 1.5, e.yaw, STYLES.stone.wall)
        const fr = e.at(mid, 0, 1.45); c.m.tile.box(fr[0], fy, fr[2], 4.6, 1.05, 0.14, e.yaw, STYLES.stone.wall)
        for (const o of [-2.24, 2.24]) { const w = e.at(mid + o, 0, 0.75); c.m.tile.box(w[0], fy, w[2], 0.14, 1.05, 1.5, e.yaw, STYLES.stone.wall) }
      }
    }
    const nf = along(p[2], p[1]), pent = nf.at(4, 0, -4); c.m.tile.box(pent[0], y + 17, pent[2], 13, 4.2, 6, nf.yaw, STYLES.stone.wall)
    const sf = along(p[15], p[14])
    for (const k of [15.5, 25]) { const q = sf.at(k, 0, -9.5); c.m.frame.drum(q[0], q[2], y + 17, y + 19.6, 2.1, 2.1, 20, [0.72, 0.74, 0.74]); c.m.frame.drum(q[0], q[2], y + 19.6, y + 19.7, 1.7, 1.7, 20, [0.2, 0.21, 0.22]) }
    const bq = sf.at(16.5, 0, -1.2); c.m.metal.box(bq[0], y + 17.6, bq[2], 24, 3.7, 0.5, sf.yaw, [1.1, 1.14, 1.2])
    const wq = sf.at(sf.L - 6, 0, -5); c.m.tile.box(wq[0], y + 17, wq[2], 9, 3, 7, sf.yaw, STYLES.stone.wall)
    const name = board(20, 2.6, (g, W, H) => {
      g.fillStyle = '#c3cbd3'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'
      g.fillStyle = '#23356f'; g.fillRect(H * 0.2, H * 0.32, H * 1.25, H * 0.4); g.fillStyle = '#c8452c'; g.beginPath(); g.moveTo(H * 0.1, H * 0.34); g.lineTo(H * 0.82, H * 0.08); g.lineTo(H * 1.55, H * 0.34); g.fill()
      g.fillStyle = '#fff'; g.font = `900 ${H * 0.36}px Arial`; g.fillText('KIMM', H * 0.32, H * 0.54, H)
      g.fillStyle = '#23272c'; g.font = `800 ${H * 0.66}px ${FONT}`; g.fillText('한국기계연구원', H * 1.95, H * 0.53, W - H * 2.2)
    })
    const nq = sf.at(16.5, 0, -0.92); name.position.set(nq[0], y + 19.45, nq[2]); name.rotation.y = Math.atan2(sf.n[0], sf.n[2]); boards.add(name)
    const fx = Math.cos(front), fz = Math.sin(front), yaw = Math.atan2(fx, fz)
    c.m.frame.box(cx + fx * (R + 2.2), y + 3.5, cz + fz * (R + 2.2), 9, 0.6, 6.2, yaw, [0.13, 0.4, 0.33])
    for (const s of [-3.4, 3.4]) c.m.tile.box(cx + fx * (R + 4.4) + fz * s, y - 0.5, cz + fz * (R + 4.4) - fx * s, 0.7, 4.1, 0.7, yaw, [0.7, 0.69, 0.66])
    c.m.render.box(cx + fx * (R + 2.2), y - 0.9, cz + fz * (R + 2.2), 10, 1, 6.4, yaw, [0.72, 0.71, 0.68])
    signs.push({ x: cx + fx * (R + 5.34), y: y + 3.8, z: cz + fz * (R + 5.34), yaw, w: 4.6, code: 'NAME', old: '' })
    signs.push({ x: cx + fx * (R + 0.2), y: y + 11, z: cz + fz * (R + 0.2), yaw, w: 6, code: 'NAME', old: 'dark' })
    label(b, north.poly, north.ground, -1, 0)
    label(b, south.poly, south.ground, -1, 0)
  }

  const map = (name: string, metres: number, bump = 1) => ({ map: tex(`${name}_c`, metres), normalMap: tex(`${name}_n`, metres, false), normalScale: new THREE.Vector2(bump, bump) })
  const mats: Record<Mat, THREE.Material> = {
    tile: new THREE.MeshStandardMaterial({ ...map('tile', 4.8), vertexColors: true, roughness: 0.72 }),
    render: new THREE.MeshStandardMaterial({ ...map('render', 6, 0.35), vertexColors: true, roughness: 0.88 }),
    metal: new THREE.MeshStandardMaterial({ ...map('metal', 2.4, 0.55), vertexColors: true, roughness: 0.55, metalness: 0.15 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x66787b, vertexColors: true, roughness: 0.04, metalness: 0.92, envMap: sky, envMapIntensity: 0.95, envMapRotation: new THREE.Euler(0, turn, 0) }),
    frame: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x0b1a33, map: solarCells(), roughness: 0.18, metalness: 0.4, side: THREE.DoubleSide }),
  }
  // a little of the wall's own colour stands in for light that pale ground throws into the shade
  for (const k of ['tile', 'render'] as const) mats[k].onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * .1;') }
  const group = new THREE.Group()
  for (const c of chunks.values()) for (const k of Object.keys(c.m) as Mat[]) {
    if (c.m[k].empty) continue
    const mesh = new THREE.Mesh(c.m[k].geometry(), mats[k])
    mesh.castShadow = k !== 'glass' && k !== 'frame'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  group.add(signMesh(signs), boards)
  return group
}

export const solarCells = () => {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#d8e4ff'; g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#4e6db0'
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.fillRect(i * 32 + 1, j * 32 + 1, 30, 30)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(0.5, 0.5)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const signMesh = (signs: Sign[]) => {
  const keys = [...new Set(signs.map(s => `${s.code}|${s.old}`))], cols = 6, cw = 340, ch = 200, rows = Math.ceil(keys.length / cols)
  const c = document.createElement('canvas')
  c.width = cols * cw; c.height = rows * ch
  const g = c.getContext('2d')!
  g.textAlign = 'center'; g.textBaseline = 'middle'
  keys.forEach((k, i) => {
    const [code, old] = k.split('|'), x = (i % cols) * cw, y = Math.floor(i / cols) * ch
    if (code === 'NAME') {
      g.fillStyle = old ? '#dcdad4' : '#30343a'; g.fillRect(x, y, cw, ch)
      g.fillStyle = old ? '#22304a' : '#f4f4f2'; g.font = `700 44px ${FONT}`; g.fillText('한국기계연구원', x + cw / 2, y + ch / 2, cw - 16)
      return
    }
    g.fillStyle = '#fbfbf9'; g.fillRect(x, y, cw, ch)
    g.fillStyle = GROUPS[code[0]] ?? '#333'; g.fillRect(x + 8, y + 8, cw - 16, ch - 62)
    g.fillStyle = '#fff'; g.font = `800 118px Arial, ${FONT}`; g.fillText(code, x + cw / 2, y + 82, cw - 40)
    g.fillStyle = '#23262b'; g.font = `700 38px ${FONT}`; g.fillText(`${old}`, x + cw / 2, y + ch - 26, cw - 30)
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  for (const s of signs) {
    const i = keys.indexOf(`${s.code}|${s.old}`), name = s.code === 'NAME', h = name ? s.w * 0.12 : (s.w * ch) / cw, u0 = (i % cols) / cols, v1 = 1 - Math.floor(i / cols) / rows
    const vMid = v1 - 0.5 / rows, half = name ? 0.125 * (cw / ch) / rows * 0.49 : 0.5 / rows, o = pos.length / 3, cs = Math.cos(s.yaw), sn = Math.sin(s.yaw)
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(s.x + cs * a * s.w / 2, s.y + b * h / 2, s.z - sn * a * s.w / 2); nor.push(sn, 0, cs)
      uv.push(u0 + (a > 0 ? 1 / cols : 0), vMid + b * half)
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx)
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }))
}
