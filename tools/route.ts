import { campus, type Pt } from '../shared/campus'
import { blocked } from '../shared/rules'

const parked = campus.cars.flatMap(([x, z, a]) => [-1.4, 0, 1.4].map(o => [x + Math.sin(a) * -o, z - Math.cos(a) * o, 1.75]))
const obstacles = [...parked, ...campus.trees.map(([x, z]) => [x, z, 0.95])]

const CELL = 1
const xs = campus.bound.map(p => p[0]), zs = campus.bound.map(p => p[1])
const X0 = Math.min(...xs), Z0 = Math.min(...zs)
const W = Math.ceil((Math.max(...xs) - X0) / CELL) + 1, H = Math.ceil((Math.max(...zs) - Z0) / CELL) + 1
const open = new Uint8Array(W * H)
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) open[j * W + i] = blocked(X0 + i * CELL, Z0 + j * CELL, 0.9) ? 0 : 1
for (const [x, z, r] of obstacles) for (let j = Math.ceil((z - r - Z0) / CELL); j <= (z + r - Z0) / CELL; j++) for (let i = Math.ceil((x - r - X0) / CELL); i <= (x + r - X0) / CELL; i++) if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(X0 + i * CELL - x, Z0 + j * CELL - z) < r) open[j * W + i] = 0
const nearest = ([x, z]: Pt) => {
  let best = -1, bd = Infinity
  const ci = Math.round((x - X0) / CELL), cj = Math.round((z - Z0) / CELL)
  for (let j = Math.max(0, cj - 4); j <= Math.min(H - 1, cj + 4); j++) for (let i = Math.max(0, ci - 4); i <= Math.min(W - 1, ci + 4); i++) {
    const d = Math.hypot(X0 + i * CELL - x, Z0 + j * CELL - z)
    if (open[j * W + i] && d < bd) { bd = d; best = j * W + i }
  }
  return best
}

/** Waypoints on open ground, for tests, load bots and recorded play-throughs. */
export const route = (from: Pt, to: Pt): Pt[] => {
  const a = nearest(to), b = nearest(from)
  const dist = new Float32Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1)
  const queue: number[][] = [[]]
  dist[a] = 0
  queue[0].push(a)
  for (let k = 0; k < queue.length; k++) for (const c of queue[k] ?? []) {
    if (Math.floor(dist[c]) !== k) continue
    if (c === b) break
    const ci = c % W, cj = (c / W) | 0
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = ci + di, j = cj + dj, n = j * W + i
      if ((!di && !dj) || i < 0 || j < 0 || i >= W || j >= H || !open[n]) continue
      if (di && dj && (!open[cj * W + i] || !open[j * W + ci])) continue
      const d = dist[c] + (di && dj ? 1.4142 : 1)
      if (d < dist[n] - 1e-4) { dist[n] = d; prev[n] = c; (queue[Math.floor(d)] ??= []).push(n) }
    }
  }
  const path: Pt[] = []
  for (let c = b; c !== -1; c = prev[c]) path.push([X0 + (c % W) * CELL, Z0 + ((c / W) | 0) * CELL])
  path.push(to)
  return path
}
