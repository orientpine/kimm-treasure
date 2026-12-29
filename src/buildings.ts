import * as THREE from 'three'
import { campus, heightAt, type Building, type Pt, type WallStyle } from '../shared/campus'
import type { Textures } from './ground'
import { Mesher, rng, type RGB, type V3 } from './mesher'

type Mat = 'tile' | 'render' | 'metal' | 'glass' | 'frame' | 'roof' | 'panel'
type Style = { mat: Mat; wall: RGB; base: RGB; bay: number; win: [number, number]; sill: number; frame: RGB; ribbon?: boolean; every?: number }
type Skin = WallStyle | 'curtain'

const STYLES: Record<Exclude<Skin, 'curtain'>, Style> = {
  stone: { mat: 'tile', wall: [0.98, 0.96, 0.92], base: [0.9, 0.88, 0.84], bay: 3.9, win: [2.1, 2.05], sill: 0.95, frame: [0.05, 0.09, 0.1] },
  panel: { mat: 'render', wall: [0.95, 0.93, 0.88], base: [0.62, 0.6, 0.57], bay: 3.3, win: [2.3, 1.6], sill: 1.0, frame: [0.75, 0.76, 0.76] },
  slab: { mat: 'tile', wall: [0.93, 0.94, 0.95], base: [0.3, 0.31, 0.33], bay: 3.1, win: [2.5, 1.35], sill: 1.05, frame: [0.08, 0.09, 0.1] },
  metal: { mat: 'metal', wall: [1.25, 1.28, 1.3], base: [0.55, 0.56, 0.57], bay: 4.6, win: [2.6, 1.1], sill: 2.1, frame: [0.7, 0.72, 0.74], every: 2 },
  dorm: { mat: 'render', wall: [0.99, 0.95, 0.87], base: [0.6, 0.42, 0.33], bay: 3.4, win: [1.9, 1.5], sill: 1.0, frame: [0.8, 0.8, 0.8] },
  dark: { mat: 'render', wall: [0.42, 0.43, 0.45], base: [0.3, 0.3, 0.32], bay: 3.6, win: [2.8, 2.0], sill: 0.7, frame: [0.05, 0.05, 0.06] },
}
const ROOFS: Record<string, RGB> = {
  white: [0.8, 0.8, 0.78], beige: [0.62, 0.57, 0.5], olive: [0.33, 0.36, 0.28], mint: [0.55, 0.72, 0.55], blue: [0.2, 0.45, 0.7], teal: [0.3, 0.6, 0.53],
  solar: [0.55, 0.56, 0.57], dark: [0.26, 0.27, 0.29], green: [0.25, 0.58, 0.42], sky: [0.42, 0.68, 0.78], gray: [0.6, 0.62, 0.65],
}
const WHITE: RGB = [1, 1, 1]
const GROUPS: Record<string, string> = { S: '#d92027', L: '#3f9b35', R: '#1c3fae' }

const area = (p: Pt[]) => p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]; return n + a[0] * b[1] - b[0] * a[1] }, 0)
const norm = (p: Pt[]) => (area(p) > 0 ? p : [...p].reverse())
const sameSpot = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.4

class Chunk {
  m = Object.fromEntries((['tile', 'render', 'metal', 'glass', 'frame', 'roof', 'panel'] as Mat[]).map(k => [k, new Mesher()])) as Record<Mat, Mesher>
}
type Sign = { x: number; y: number; z: number; yaw: number; w: number; code: string; old: string }

/** Tints and south-face grids follow the aerial and press photographs of each building. */
const LOOKS: Record<string, { wall?: RGB; base?: RGB; grid?: boolean; band?: RGB }> = {
  R1: { grid: true }, R2: { wall: [0.9, 0.87, 0.82], base: [0.5, 0.45, 0.4], grid: true }, S1: { wall: [0.95, 0.9, 0.82], grid: true }, S2: { wall: [0.88, 0.86, 0.83], grid: true, band: [0.24, 0.5, 0.36] },
  S3: { wall: [0.93, 0.93, 0.86], band: [0.36, 0.42, 0.3] }, S4: { wall: [0.94, 0.95, 0.97], band: [0.16, 0.4, 0.68] }, S5: { wall: [0.96, 0.95, 0.92], band: [0.33, 0.37, 0.29] },
  S6: { wall: [0.9, 0.85, 0.78], grid: true }, S7: { wall: [0.93, 0.89, 0.83] }, S8: { wall: [0.95, 0.96, 0.92], band: [0.48, 0.68, 0.5] }, L1: { wall: [0.93, 0.95, 0.94], band: [0.22, 0.55, 0.47] },
  L2A: { band: [0.2, 0.22, 0.5] }, L2B: { band: [0.2, 0.22, 0.5] }, L2C: { band: [0.2, 0.22, 0.5] }, L4: { band: [0.12, 0.34, 0.62] }, L5: { wall: [0.94, 0.9, 0.84] }, R3: { wall: [0.97, 0.97, 0.95] },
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
  let look: (typeof LOOKS)[string] = {}

  const wall = (c: Chunk, a: Pt, b: Pt, y0: number, low: number, h: number, floors: number, skin: Skin, door: number | null, plain: boolean) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (L < 0.05) return
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, n: V3 = [dz, 0, -dx]
    const at = (s: number, y: number, out = 0): V3 => [a[0] + dx * s + n[0] * out, y, a[1] + dz * s + n[2] * out]
    const face = (m: Mesher, s0: number, s1: number, y1: number, y2: number, col: RGB, out = 0) =>
      m.quad([at(s0, y1, out), at(s1, y1, out), at(s1, y2, out), at(s0, y2, out)], n, [[s0, y1], [s1, y1], [s1, y2], [s0, y2]], col)
    const hole = (s0: number, s1: number, y1: number, y2: number, deep: number, frame: RGB, bars: number, rail: boolean) => {
      const f = c.m.frame, inner = at(0, 0, -deep), off: V3 = [inner[0] - a[0], 0, inner[2] - a[1]]
      const inn = (p: V3): V3 => [p[0] + off[0], p[1], p[2] + off[2]]
      const A = at(s0, y1), B = at(s1, y1), C = at(s1, y2), D = at(s0, y2), uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
      const lip: RGB = [0.62, 0.62, 0.6]
      f.quad([A, B, inn(B), inn(A)], [0, 1, 0], uv, lip); f.quad([D, C, inn(C), inn(D)], [0, -1, 0], uv, lip)
      f.quad([A, D, inn(D), inn(A)], [dx, 0, dz], uv, lip); f.quad([B, C, inn(C), inn(B)], [-dx, 0, -dz], uv, lip)
      const t = 0.55 + rand() * 0.6, g: RGB = rand() < 0.16 ? [2.6, 2.7, 2.6] : [t, t * 1.02, t]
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
    const st = { ...STYLES[skin], ...(look.wall && { wall: look.wall }), ...(look.base && { base: look.base }) }, m = c.m[st.mat], fh = h / floors, top = y0 + h
    if (low < y0) face(c.m.render, 0, L, low, y0, [0.5, 0.49, 0.47])
    const bays = Math.max(0, Math.floor((L - 0.8) / st.bay))
    if (plain || !bays) { face(c.m.render, 0, L, y0, y0 + 0.9, st.base, 0.03); face(m, 0, L, y0, top + 0.8, st.wall); return }
    const pad = (L - bays * st.bay) / 2
    if (pad > 0) { face(m, 0, pad, y0, top, st.wall); face(m, L - pad, L, y0, top, st.wall) }
    face(m, 0, L, top, top + 0.8, st.wall)
    face(c.m.frame, 0, L, top + 0.72, top + 0.84, [0.72, 0.72, 0.7], 0.05)
    if (look.band) face(c.m.frame, 0, L, top + 0.12, top + 0.72, look.band, 0.04)
    if (look.grid && n[2] > 0.7 && L > 12) {
      const yaw = Math.atan2(n[0], n[2]), pale: RGB = [st.wall[0] * 0.98, st.wall[1] * 0.98, st.wall[2] * 0.98]
      for (let i = 0; i <= bays; i++) { const p = at(pad + i * st.bay, 0, 0.35); c.m.render.box(p[0], y0 + fh - 0.2, p[2], 0.3, h - fh + 0.4, 0.75, yaw, pale) }
      for (let j = 1; j <= floors; j++) { const p = at(L / 2, 0, 0.38); c.m.render.box(p[0], y0 + j * fh - 0.2, p[2], bays * st.bay + 0.3, 0.24, 0.85, yaw, pale) }
    }
    const doorBay = door === null ? -1 : Math.max(0, Math.min(bays - 1, Math.floor((door * L - pad) / st.bay)))
    for (let j = 0; j < floors; j++) for (let i = 0; i < bays; i++) {
      const s0 = pad + i * st.bay, s1 = s0 + st.bay, y1 = y0 + j * fh, y2 = y1 + fh
      const wallC = j === 0 && (skin === 'slab' || skin === 'dorm') ? st.base : st.wall
      const isDoor = j === 0 && i === doorBay
      const shutter = !isDoor && skin === 'metal' && j === 0 && (i * 7 + Math.floor(L)) % 5 === 2 && fh > 3
      if (!isDoor && !shutter && st.every && (i + j) % st.every) { face(m, s0, s1, y1, y2, wallC); continue }
      const w = isDoor ? Math.min(st.bay - 0.3, 3) : shutter ? 3.6 : st.win[0], ph = isDoor ? Math.min(fh - 0.4, 2.7) : shutter ? Math.min(fh - 0.5, 3.4) : Math.min(st.win[1], fh - 0.9)
      const lowY = isDoor || shutter ? y1 : y1 + Math.min(st.sill, fh - ph - 0.35), a0 = s0 + (st.bay - w) / 2, a1 = a0 + w
      face(m, s0, a0, y1, y2, wallC); face(m, a1, s1, y1, y2, wallC)
      if (lowY > y1) face(m, a0, a1, y1, lowY, wallC)
      face(m, a0, a1, lowY + ph, y2, wallC)
      if (shutter) { face(c.m.metal, a0, a1, lowY, lowY + ph, [0.75, 0.8, 0.88], -0.15); continue }
      hole(a0, a1, lowY, lowY + ph, isDoor ? 0.6 : 0.36, st.frame, isDoor ? 4 : 2, !isDoor)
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
    c.m[skin === 'metal' ? 'metal' : 'roof'].flat(poly, y, skin === 'metal' ? [col[0] * 1.3, col[1] * 1.3, col[2] * 1.3] : col)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (L < 0.3 || skin === 'curtain') continue
      const nx = ((b[1] - a[1]) / L) * 0.3, nz = (-(b[0] - a[0]) / L) * 0.3
      c.m.roof.quad([[a[0] - nx, y, a[1] - nz], [b[0] - nx, y, b[1] - nz], [b[0] - nx, y + 0.8, b[1] - nz], [a[0] - nx, y + 0.8, a[1] - nz]], [-nx / 0.3, 0, -nz / 0.3], [[0, 0], [L, 0], [L, 1], [0, 1]], [0.75, 0.74, 0.7])
      c.m.roof.quad([[a[0], y + 0.8, a[1]], [b[0], y + 0.8, b[1]], [b[0] - nx, y + 0.8, b[1] - nz], [a[0] - nx, y + 0.8, a[1] - nz]], [0, 1, 0], [[0, 0], [L, 0], [L, 1], [0, 1]], [0.8, 0.79, 0.76])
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

  const solid = (raw: Pt[], h: number, floors: number, skin: Skin, roof: string, door: Pt | null, others: Pt[][] = [], y0?: number) => {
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
      wall(c, a, b, ground, Math.min(...hs) - 1, h, floors, skin, i === di ? dt : null, shared)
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
    const w = Math.min(5.2, b.h * 0.42)
    for (const k of edges.toSorted((p, q) => q.L - p.L).slice(0, 3)) if (k.L > w + 1.5) put(k, k.L > 24 ? 0.12 : 0.5, ground + b.h - w * 0.32, w)
  }

  for (const b of [...campus.buildings, ...campus.neighbours]) {
    look = LOOKS[b.code] ?? {}
    if (b.code === 'R1') { headquarters(b); continue }
    const twins = campus.buildings.filter(o => o !== b && (o.code === 'S6' || o.code === 'S7') && (b.code === 'S6' || b.code === 'S7')).map(o => o.poly)
    const r = solid(b.poly, b.h, b.floors, b.style, b.roof, b.door ?? null, twins)
    if (b.code) label(b, r.poly, r.ground, r.di, r.dt)
  }

  /** R1 follows the public photographs: two stone wings, a round stone lobby between them and glass links. */
  function headquarters(b: Building) {
    const p = b.poly, pick = (...i: number[]) => i.map(k => p[k]), y = heightAt(...b.door!)
    const north = solid(pick(0, 1, 2, 39, 40, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56), 17, 4, 'stone', 'white', null, [], y)
    solid(pick(40, 41, 42, 43, 44, 45, 46), 9, 2, 'stone', 'beige', null, [], y)
    const south = solid([p[15], p[16], p[17], p[18], p[19], p[31], p[14]], 17, 4, 'stone', 'white', null, [], y)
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
    c.m.roof.flat(ring, y + h - 0.6, [0.18, 0.36, 0.33])
    const fx = Math.cos(front), fz = Math.sin(front), yaw = Math.atan2(fx, fz)
    c.m.frame.box(cx + fx * (R + 2.2), y + 3.5, cz + fz * (R + 2.2), 8, 0.75, 5.6, yaw, [0.2, 0.22, 0.25])
    for (const s of [-3.4, 3.4]) c.m.tile.box(cx + fx * (R + 4.4) + fz * s, y - 0.5, cz + fz * (R + 4.4) - fx * s, 0.7, 4.1, 0.7, yaw, [0.7, 0.69, 0.66])
    c.m.render.box(cx + fx * (R + 2.2), y - 0.9, cz + fz * (R + 2.2), 10, 1, 6.4, yaw, [0.72, 0.71, 0.68])
    signs.push({ x: cx + fx * (R + 5.03), y: y + 3.88, z: cz + fz * (R + 5.03), yaw, w: 6.4, code: 'NAME', old: '' })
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
    roof: new THREE.MeshStandardMaterial({ ...map('render', 6), vertexColors: true, roughness: 0.9 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x0b1a33, map: solarCells(), roughness: 0.18, metalness: 0.4, side: THREE.DoubleSide }),
  }
  const group = new THREE.Group()
  for (const c of chunks.values()) for (const k of Object.keys(c.m) as Mat[]) {
    if (c.m[k].empty) continue
    const mesh = new THREE.Mesh(c.m[k].geometry(), mats[k])
    mesh.castShadow = k !== 'glass' && k !== 'frame'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  group.add(signMesh(signs))
  return group
}

const solarCells = () => {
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

const FONT = '"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif'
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
