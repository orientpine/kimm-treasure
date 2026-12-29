import * as THREE from 'three'
import { campus, heightAt, yardAt } from '../shared/campus'
import { FONT } from './gate'
import type { Textures } from './ground'
import { Mesher, rng, type RGB, type V3 } from './mesher'

const { u, parts } = campus.yard, YAW = Math.atan2(-u[1], u[0])
const V: V3 = [u[1], 0, -u[0]], U: V3 = [u[0], 0, u[1]], neg = (v: V3): V3 => [-v[0], -v[1], -v[2]]
const RED: RGB = [1.15, 0.2, 0.09], WHITE: RGB = [0.93, 0.94, 0.94], BLACK: RGB = [0.03, 0.03, 0.035], ORANGE = '#e8512b', LONG = 38.5

const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) => {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat) }
  return t
}

/** Bare earth with tyre and track marks, drawn from scratch. */
const earth = () => canvas(2048, 736, g => {
  const r = rng(31)
  g.scale(4 / 3, 4 / 3)
  g.fillStyle = '#6d5540'; g.fillRect(0, 0, 1536, 560)
  for (let i = 0; i < 260; i++) { g.fillStyle = r() < 0.5 ? 'rgba(60,40,24,.07)' : 'rgba(178,150,116,.09)'; g.beginPath(); g.ellipse(r() * 1536, r() * 560, 30 + r() * 120, 12 + r() * 40, r() * 3, 0, 7); g.fill() }
  for (let i = 0; i < 42000; i++) { const s = 0.7 + r() * r() * 2.2; g.fillStyle = r() < 0.55 ? 'rgba(38,26,17,.3)' : 'rgba(186,160,128,.24)'; g.fillRect(r() * 1536, r() * 560, s, s) }
  for (let k = 0; k < 15; k++) {
    const y0 = 40 + r() * 480, y1 = 40 + r() * 480, bend = (r() - 0.5) * 160, x0 = r() * 700, len = 500 + r() * 700, wide = r() < 0.5 ? 13 : 20
    for (const side of [0, wide * 4]) for (let s = 0; s < len; s += 7) {
      const f = s / len, x = x0 + s, y = y0 + (y1 - y0) * f + Math.sin(f * 3.1) * bend + side
      g.save(); g.translate(x, y); g.rotate(Math.atan2(y1 - y0 + Math.cos(f * 3.1) * bend * 3.1, len))
      g.fillStyle = 'rgba(36,25,16,.4)'; g.fillRect(-1.5, -wide / 2, 3.2, wide); g.fillStyle = 'rgba(188,160,126,.18)'; g.fillRect(2, -wide / 2, 2, wide); g.restore()
    }
  }
}, [1 / 39.4, 1 / 14.1])

/** Flat shapes only: arcs, a digger, a tipper, a flying frame and a tractor. */
const mural = (g: CanvasRenderingContext2D, W: number, H: number) => {
  g.fillStyle = '#bfc3c6'; g.fillRect(0, 0, W, H)
  for (let x = 0; x < W; x += H * 0.13) { g.fillStyle = 'rgba(80,88,96,.16)'; g.fillRect(x, 0, H * 0.02, H); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x + H * 0.05, 0, H * 0.04, H) }
  const arc = (x: number, y: number, r: number, w: number, c: string, a = Math.PI, b = Math.PI * 2) => { g.strokeStyle = c; g.lineWidth = w * H; g.beginPath(); g.arc(x * H, y * H, r * H, a, b); g.stroke() }
  const shape = (x: number, y: number, k: number, c: string, pts: number[][]) => { g.fillStyle = c; g.beginPath(); for (const [a, b] of pts) g.lineTo((x + a * k) * H, (y + b * k) * H); g.closePath(); g.fill() }
  arc(0.35, 1.05, 0.62, 0.2, ORANGE); arc(0.9, 0.2, 0.75, 0.11, '#c81f52', 0.35, 2.1)
  const digger = (x: number, y: number, k: number) => {
    shape(x, y, k, '#23282d', [[-0.5, 0.42], [0.5, 0.42], [0.58, 0.52], [0.5, 0.64], [-0.5, 0.64], [-0.58, 0.52]])
    shape(x, y, k, '#eef1f5', [[-0.5, 0.4], [-0.52, 0.12], [-0.2, 0.05], [0.32, 0.05], [0.44, 0.4]]); shape(x, y, k, '#2c333b', [[0.02, 0.1], [0.28, 0.1], [0.36, 0.28], [0.02, 0.28]])
    shape(x, y, k, '#dfe4ec', [[0.3, 0.14], [0.72, -0.5], [0.86, -0.48], [0.46, 0.22]]); shape(x, y, k, '#c5ccd8', [[0.7, -0.52], [0.86, -0.54], [1.2, 0.06], [1.08, 0.1]]); shape(x, y, k, '#3a4048', [[1.04, 0.04], [1.24, 0.02], [1.26, 0.3], [1, 0.32]])
  }
  digger(5.1, 0.32, 0.8)
  shape(7.4, 0.42, 0.75, '#eef1f5', [[-0.7, -0.2], [0.5, -0.42], [0.62, 0.05], [-0.5, 0.2]]); shape(7.4, 0.42, 0.75, '#6b4d32', [[-0.6, -0.24], [0.45, -0.46], [0.3, -0.56], [-0.3, -0.46]]); shape(7.4, 0.42, 0.75, '#2c333b', [[0.5, -0.1], [0.86, -0.08], [0.9, 0.3], [-0.6, 0.3], [-0.6, 0.2], [0.5, 0.12]])
  g.fillStyle = '#1c2024'; for (const x of [7, 7.35, 7.95]) { g.beginPath(); g.arc(x * H, 0.7 * H, 0.1 * H, 0, 7); g.fill() }
  arc(10.4, 1.1, 0.5, 0.15, '#3d9b3a'); arc(10.1, 0.1, 0.95, 0.1, '#2444a8', -0.2, 1.6)
  shape(9.2, 0.45, 0.5, '#e6ae22', [[-0.2, -0.16], [0.2, -0.16], [0.26, 0.2], [-0.26, 0.2]]); g.strokeStyle = '#30353a'; g.lineWidth = H * 0.02
  for (const [a, b] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) { g.beginPath(); g.moveTo(9.2 * H, 0.45 * H); g.lineTo((9.2 + a) * H, (0.45 + b) * H); g.stroke(); g.beginPath(); g.ellipse((9.2 + a) * H, (0.45 + b) * H, 0.14 * H, 0.03 * H, 0, 0, 7); g.stroke() }
  shape(12.6, 0.4, 0.7, '#2459b8', [[-0.35, -0.1], [-0.3, -0.45], [0.1, -0.45], [0.14, -0.1], [0.6, -0.06], [0.62, 0.25], [-0.4, 0.25]]); g.fillStyle = '#1c2024'; g.beginPath(); g.arc(12.42 * H, 0.62 * H, 0.21 * H, 0, 7); g.arc(12.98 * H, 0.68 * H, 0.14 * H, 0, 7); g.fill()
  arc(14.2, 1.05, 0.5, 0.14, '#e0c52a'); arc(14.9, 0.5, 0.3, 0.1, '#3d9b3a', 0, 6.3); arc(15.9, 1.1, 0.7, 0.16, ORANGE)
  g.fillStyle = '#23272c'; g.font = `800 ${H * 0.13}px ${FONT}`; for (const x of [2.1, 8.4, 11.2]) g.fillText('한국기계연구원', x * H, 0.24 * H)
}

/** The industrial machinery autonomy test bed beside S8-1, simplified: earth yard, printed hoarding, container office, open shed and one white digger. */
export const testBed = (tex: Textures) => {
  const group = new THREE.Group(), flat = new Mesher(), sheet = new Mesher(), dots = new Mesher(), y0 = heightAt(...yardAt(24, 7))
  const P = (s: number, y: number, t: number): V3 => { const p = yardAt(s, t); return [p[0], y0 + y, p[1]] }
  const box = (m: Mesher, s0: number, s1: number, t0: number, t1: number, lo: number, hi: number, c: RGB) => { const p = P((s0 + s1) / 2, lo, (t0 + t1) / 2); m.box(...p, s1 - s0, hi - lo, t1 - t0, YAW, c) }
  // hoarding print, name sign and shed print share one sheet of 2048 x 256
  const prints = new Mesher(), sheetOf = document.createElement('canvas'), ink = sheetOf.getContext('2d')!
  sheetOf.width = 2048; sheetOf.height = 256
  const hang = (s: number, y: number, t: number, n: V3, w: number, h: number, [px, py, pw, ph]: [number, number, number, number], draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) => {
    ink.save(); ink.translate(px, py); ink.beginPath(); ink.rect(0, 0, pw, ph); ink.clip(); draw(ink, pw, ph); ink.restore()
    const o = P(s, y, t), q = (a: number, b: number): V3 => [o[0] + n[2] * a * w / 2, o[1] + (b * h) / 2, o[2] - n[0] * a * w / 2], u0 = (px + 1) / 2048, u1 = (px + pw - 1) / 2048, v0 = 1 - (py + ph - 1) / 256, v1 = 1 - (py + 1) / 256
    prints.quad([q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)], n, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [1, 1, 1])
  }
  const face = (m: Mesher, s0: number, t0: number, s1: number, t1: number, lo: number, hi: number, n: V3, c: RGB) => { const L = Math.hypot(s1 - s0, t1 - t0); m.quad([P(s0, lo, t0), P(s1, lo, t1), P(s1, hi, t1), P(s0, hi, t0)], n, [[0, lo], [L, lo], [L, hi], [0, hi]], c) }

  // earth: a fine sheet over the terrain, rutted along the yard
  const NS = 72, NT = 26, pos: number[] = [], uv: number[] = [], idx: number[] = []
  for (let j = 0; j <= NT; j++) for (let i = 0; i <= NS; i++) {
    const s = 0.12 + (i / NS) * 39.4, t = 0.12 + (j / NT) * 14.1, [x, z] = yardAt(s, t), edge = Math.min(1, (39.5 - s) / 1.5, j / 2, (NT - j) / 2)
    pos.push(x, heightAt(x, z) + 0.05 + Math.max(0, edge) * (0.04 + 0.05 * Math.sin(t * 3.7 + Math.sin(s * 0.3) * 2) * Math.sin(s * 0.9 + t)), z); uv.push((i / NS) * 39.4, (j / NT) * 14.1)
    if (i < NS && j < NT) { const o = j * (NS + 1) + i; idx.push(o, o + 1, o + NS + 1, o + 1, o + NS + 2, o + NS + 1) }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals()
  const soil = earth(), ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: soil, normalMap: tex('grass_n', 2.6, false), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  ground.receiveShadow = true
  group.add(ground)

  // hoarding: dotted white sheets and black posts inside, concrete foot and print outside
  const TOP = 2.95
  face(dots, 0, 0.12, LONG, 0.12, 0.1, 2.5, V, WHITE); face(dots, 0.12, 0, 0.12, 14.4, 0.1, 2.5, U, WHITE); face(dots, 0, 14.26, 52, 14.26, 0.1, 2.5, neg(V), WHITE); face(dots, 51.98, -3.8, 51.98, 14.4, 0.1, 2.5, neg(U), WHITE)
  box(flat, 0, LONG, -0.12, 0.1, -1, 0.7, [0.62, 0.61, 0.57]); box(flat, 0, LONG, -0.06, 0.08, 0.7, TOP, [0.72, 0.74, 0.76])
  box(flat, -0.1, 0.1, 0, 14.4, -1, 2.5, [0.7, 0.72, 0.74]); box(flat, 0, 52.2, 14.3, 14.5, -1, 2.5, [0.7, 0.72, 0.74]); box(flat, 52, 52.2, -3.8, 14.5, -1, 2.5, [0.7, 0.72, 0.74])
  for (let s = 1.4; s < 52; s += 2.75) { if (s < LONG) box(flat, s - 0.13, s + 0.13, 0.1, 0.36, -0.2, 2.6, BLACK); if (s < 39) box(flat, s - 0.13, s + 0.13, 14.02, 14.28, -0.2, 2.6, BLACK) }
  for (let t = 2.4; t < 14; t += 2.4) box(flat, 0.1, 0.36, t - 0.13, t + 0.13, -0.2, 2.6, BLACK)
  hang(LONG / 2, 0.7 + 1.125, -0.13, neg(V), LONG, 2.25, [0, 0, 2048, 120], mural)
  box(flat, 0.9, 14.1, -0.1, 0.1, 3.5, 5.3, BLACK)
  for (const s of [2.4, 7.5, 12.6]) box(flat, s - 0.09, s + 0.09, 0.1, 0.28, 0, 5.1, BLACK)
  hang(7.5, 4.4, -0.12, neg(V), 13.2, 1.8, [0, 124, 960, 130], (g, W, H) => {
    g.fillStyle = '#08090b'; g.fillRect(0, 0, W, H); g.fillStyle = '#f6f6f6'; g.textBaseline = 'middle'; g.font = `900 ${H * 0.34}px Arial`; g.fillText('KIMM', H * 0.35, H * 0.52)
    g.font = `800 ${H * 0.5}px ${FONT}`; g.fillText('산업기계 자율화 실증 테스트베드', H * 1.6, H * 0.52, W - H * 1.95)
  })

  // container office: the upper box sits back and leaves a balcony over the yard
  const [c0, c1, d0, d1] = parts.cabin
  box(sheet, c0, c1, d0, d1, 0.15, 2.75, RED); box(flat, c0, c1, d0, d1, -0.5, 0.15, [0.55, 0.54, 0.5]); box(sheet, c0 + 2.2, c1, d0, d1, 2.95, 5.55, RED); box(flat, c0 - 0.1, c1, d0 - 0.1, d1 + 0.1, 2.75, 2.95, [0.75, 0.76, 0.76])
  box(flat, c0 - 0.03, c0, d0 + 1, d1 - 1.4, 1.05, 2.05, [0.9, 0.91, 0.91]); box(flat, c0 + 2.17, c0 + 2.2, d0 + 2.6, d1 - 2.6, 3.95, 4.95, [0.9, 0.91, 0.91])
  for (const [s, a, b, lo] of [[c0 - 0.05, d0 + 1.1, d1 - 1.5, 1.13], [c0 + 2.15, d0 + 2.7, d1 - 2.7, 4.03]]) for (let k = 0; k < 3; k++) box(flat, s, s + 0.03, a + ((b - a) * k) / 3 + 0.05, a + ((b - a) * (k + 1)) / 3 - 0.05, lo, lo + 0.84, [0.14, 0.19, 0.22])
  box(flat, c0 - 0.75, c0, d0 + 0.9, d1 - 1.3, 2.2, 2.28, [0.6, 0.57, 0.52])
  for (let t = d0; t <= d1 + 0.01; t += (d1 - d0) / 26) box(flat, c0 - 0.03, c0, t - 0.015, t + 0.015, 2.95, 4, [0.88, 0.89, 0.89])
  box(flat, c0 - 0.05, c0 + 0.01, d0, d1, 3.98, 4.04, [0.88, 0.89, 0.89]); for (const t of [d0, d1]) box(flat, c0, c0 + 2.2, t - 0.03, t + 0.03, 3.98, 4.04, [0.88, 0.89, 0.89])

  // open shed under an orange gable roof
  const [g0, g1] = [42.8, 52], [h0, h1] = [-12.6, -3.8], mid = (h0 + h1) / 2, tint: RGB = [1.1, 0.27, 0.08]
  for (const k of ['shedNorth', 'shedBack', 'shedSouth'] as const) { const [a, b, c, d] = parts[k]; box(sheet, a, b, c, d, -0.3, 3.6, [0.95, 0.94, 0.95]) }
  { const [a, b, c, d] = parts.shedFront; box(flat, a, b, c, d, -0.3, 2.4, tint) }
  for (const s of [g0 + 0.2, (g0 + g1) / 2, g1 - 0.2]) for (const t of [h0 + 0.2, h1 - 0.2]) box(flat, s - 0.12, s + 0.12, t - 0.12, t + 0.12, -0.3, 3.8, BLACK)
  for (const [t0, side] of [[h0 - 0.5, 1], [h1 + 0.5, -1]]) {
    const l = Math.hypot(mid - t0, 1.5), n: V3 = [(-V[0] * side * 1.5) / l, Math.abs(mid - t0) / l, (-V[2] * side * 1.5) / l], ring = (d: number): [V3, V3, V3, V3] => [P(g0 - 0.7, 3.6 + d, t0), P(g1 + 0.4, 3.6 + d, t0), P(g1 + 0.4, 5.1 + d, mid), P(g0 - 0.7, 5.1 + d, mid)]
    sheet.quad(ring(0.12), n, [[0, 0], [0, 10], [5, 10], [5, 0]], tint); flat.quad(ring(0), neg(n), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.3, 0.3, 0.3])
    flat.quad([P(g0 - 0.7, 3.6, t0), P(g0 - 0.7, 3.8, t0), P(g0 - 0.7, 5.3, mid), P(g0 - 0.7, 5.1, mid)], neg(U), [[0, 0], [1, 0], [1, 1], [0, 1]], tint)
  }
  { const [, , c, d] = parts.shedFront, w = d - c; hang(g0 - 0.02, 1.2, (c + d) / 2, neg(U), w, 2.3, [970, 124, 226, 130], (g, W, H) => {
    g.fillStyle = ORANGE; g.fillRect(0, 0, W, H); g.lineWidth = H * 0.17
    for (const [x, y, r, c2] of [[0.45, 0.75, 0.3, '#2444a8'], [1.15, 0.55, 0.42, '#3d9b3a'], [1.6, 1, 0.4, '#e0c52a']] as const) { g.strokeStyle = c2; g.beginPath(); g.arc(x * H, y * H, r * H, 0, 7); g.stroke() }
  }) }
  // two greenhouses further along the drive: backdrop only, solid to walk into
  for (const [a, b, c, d] of [parts.glassA, parts.glassB]) {
    const m = (c + d) / 2, pane: RGB = [0.36, 0.47, 0.47], bar: RGB = [0.86, 0.88, 0.88], l = Math.hypot((d - c) / 2, 0.8)
    box(flat, a, b, c, d, -0.3, 0.45, [0.7, 0.69, 0.66]); box(flat, a + 0.03, b - 0.03, c + 0.03, d - 0.03, 0.45, 2.3, pane)
    for (const [e, side] of [[c, -1], [d, 1]]) flat.quad([P(a, 2.3, e), P(b, 2.3, e), P(b, 3.1, m), P(a, 3.1, m)], [(V[0] * side * 0.8) / l, (d - c) / 2 / l, (V[2] * side * 0.8) / l], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.5, 0.6, 0.6])
    for (const [s, n] of [[a, neg(U)], [b, U]] as [number, V3][]) flat.quad([P(s, 2.3, c), P(s, 2.3, d), P(s, 3.1, m), P(s, 3.1, m)], n, [[0, 0], [1, 0], [1, 1], [0, 1]], pane)
    const post = (s: number, t: number, hi: number) => box(flat, s - 0.05, s + 0.05, t - 0.05, t + 0.05, 0.45, hi, bar)
    for (let k = 0; k <= 5; k++) for (const e of [c, d]) post(a + ((b - a) * k) / 5, e, 2.34)
    for (const s of [a, b]) { for (const k of [1, 2]) post(s, c + ((d - c) * k) / 3, 2.8); for (const y of [1.3, 2.28]) box(flat, s - 0.05, s + 0.05, c, d, y, y + 0.08, bar) }
    for (const e of [c, d]) for (const y of [1.3, 2.28]) box(flat, a, b, e - 0.05, e + 0.05, y, y + 0.08, bar)
  }
  { const [a, b, c, d] = parts.store; box(sheet, a, b, c, d, 0, 2.6, [0.24, 0.34, 0.24]) }

  // the digger: white, tracked, no maker's name
  const at = 24.6, tc = 5.3, white: RGB = [0.92, 0.93, 0.92], steel: RGB = [0.16, 0.17, 0.18]
  const beam = (a: [number, number], b: [number, number], h: number, w: number, c: RGB) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * (h / 2), ny = ((b[0] - a[0]) / l) * (h / 2), q = (p: [number, number], k: number, t: number) => P(at + p[0] + nx * k, p[1] + ny * k, tc + t), dir = (s: number, y: number): V3 => [U[0] * s, y, U[2] * s], uv4: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]], n = dir(nx / (h / 2), ny / (h / 2)), e = dir((b[0] - a[0]) / l, (b[1] - a[1]) / l)
    for (const [t, m] of [[w / 2, V], [-w / 2, neg(V)]] as [number, V3][]) flat.quad([q(a, -1, t), q(b, -1, t), q(b, 1, t), q(a, 1, t)], m, uv4, c)
    for (const [k, m] of [[1, n], [-1, neg(n)]] as [number, V3][]) flat.quad([q(a, k, -w / 2), q(b, k, -w / 2), q(b, k, w / 2), q(a, k, w / 2)], m, uv4, c)
    for (const [p, m] of [[a, neg(e)], [b, e]] as [[number, number], V3][]) flat.quad([q(p, -1, -w / 2), q(p, 1, -w / 2), q(p, 1, w / 2), q(p, -1, w / 2)], m, uv4, c)
  }
  for (const t of [-1.05, 1.05]) { box(flat, at - 1.5, at + 1.5, tc + t - 0.24, tc + t + 0.24, 0.1, 0.78, steel); box(flat, at - 1.75, at + 1.75, tc + t - 0.22, tc + t + 0.22, 0.24, 0.62, steel) }
  box(flat, at - 0.9, at + 0.9, tc - 0.8, tc + 0.8, 0.42, 0.95, [0.24, 0.25, 0.26]); box(flat, at - 2.3, at - 2.1, tc - 1.25, tc + 1.25, 0.12, 0.62, [0.5, 0.52, 0.55]); beam([-0.9, 0.5], [-2.1, 0.36], 0.18, 1.2, steel)
  box(flat, at - 1.05, at + 2.1, tc - 1.2, tc + 1.2, 0.98, 1.3, steel); box(flat, at + 0.35, at + 2.2, tc - 1.2, tc + 1.2, 1.3, 2.15, white); box(flat, at - 1.05, at + 0.35, tc - 1.2, tc - 0.1, 1.3, 1.8, white)
  box(flat, at - 1.05, at + 0.35, tc + 0.05, tc + 1.2, 1.3, 2.75, [0.07, 0.09, 0.1]); box(flat, at - 1.15, at + 0.45, tc, tc + 1.25, 2.75, 2.88, white); for (const s of [at - 1.08, at + 0.3]) for (const t of [tc + 0.03, tc + 1.14]) box(flat, s, s + 0.09, t, t + 0.09, 1.3, 2.76, white)
  beam([-0.7, 1.5], [-2, 3.5], 0.42, 0.34, white); beam([-1.9, 3.5], [-3.3, 3.75], 0.36, 0.34, white); beam([-3.15, 3.95], [-3.95, 1.75], 0.3, 0.3, white); beam([-1.1, 1.5], [-2.05, 2.95], 0.13, 0.13, steel); beam([-3.7, 1.75], [-3.95, 0.95], 0.66, 0.85, [0.42, 0.4, 0.37])

  const add = (m: Mesher, mat: THREE.Material, shadow = true) => { const x = new THREE.Mesh(m.geometry(), mat); x.castShadow = shadow; x.receiveShadow = true; group.add(x) }
  const print = new THREE.CanvasTexture(sheetOf)
  print.colorSpace = THREE.SRGBColorSpace; print.anisotropy = 8
  add(prints, new THREE.MeshStandardMaterial({ map: print, roughness: 0.55 }), false)
  add(flat, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }))
  add(sheet, new THREE.MeshStandardMaterial({ map: tex('metal_c', 1.6), normalMap: tex('metal_n', 1.6, false), vertexColors: true, roughness: 0.6 }))
  add(dots, new THREE.MeshStandardMaterial({ map: canvas(128, 128, g => {
    g.fillStyle = '#eceeee'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(70,80,86,.2)'; g.fillRect(0, 0, 3, 128); g.fillRect(64, 0, 2, 128); g.fillStyle = '#8d979b'
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j * 3) % 4 !== 0) { g.beginPath(); g.arc(i * 16 + 8 + (j % 2) * 5, j * 16 + 8, 2.3, 0, 7); g.fill() }
  }, [1 / 1.1, 1 / 1.1]), vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), false)
  return group
}
