import { campus, inPoly, type Pt } from './campus'
import { SOLO, type Track } from './course'
import { paved, room } from './land'

const X0 = -300, Z0 = -372, WIDE = 600, TALL = 624
/** Steps to the cells round one, up to a knight's move, so that ways are not all at 45 degrees. */
const MOVES: Pt[] = []
for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if ((i || j) && !(i % 2 === 0 && j % 2 === 0)) MOVES.push([i, j])

/** Per size of cell, which cells lie inside a building: slow to find and the same for every machine. */
const indoors = new Map<number, Uint8Array>()

/** Quickest ways to each stop from anywhere, for the arrow on the screen and for driving by computer. It decides nothing about a race. */
export class Ways {
  readonly nx: number; readonly nz: number
  private known: Float32Array[] = []
  private cost: Float32Array

  /** soft: how many metres of road a metre of grass is worth; ram: for a machine that parked cars do not stop. */
  constructor(readonly cell: number, soft: number, private ram = false, private track: Track = SOLO) {
    this.nx = Math.ceil(WIDE / cell); this.nz = Math.ceil(TALL / cell)
    this.cost = new Float32Array(this.nx * this.nz)
    const inside = this.inside()
    for (let i = 0; i < this.nx; i++) for (let j = 0; j < this.nz; j++) { const [x, z] = this.spot(i * this.nz + j), free = room(x, z, 3, ram, track.laid); this.cost[i * this.nz + j] = free < 1.25 || inside[i * this.nz + j] ? Infinity : (paved(x, z) ? 1 : soft) * (free < 2 ? 1.5 : free < 3 ? 1.1 : 1) }
  }
  private inside() {
    const known = indoors.get(this.cell)
    if (known) return known
    const out = new Uint8Array(this.nx * this.nz)
    for (const { poly } of campus.buildings) {
      const xs = poly.map(p => p[0]), zs = poly.map(p => p[1])
      // a cell further out on each side, so that rounding cannot leave one out
      const i0 = Math.max(0, Math.floor((Math.min(...xs) - X0) / this.cell) - 1), i1 = Math.min(this.nx - 1, Math.ceil((Math.max(...xs) - X0) / this.cell) + 1)
      const j0 = Math.max(0, Math.floor((Math.min(...zs) - Z0) / this.cell) - 1), j1 = Math.min(this.nz - 1, Math.ceil((Math.max(...zs) - Z0) / this.cell) + 1)
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = i * this.nz + j; if (!out[c] && inPoly(...this.spot(c), poly)) out[c] = 1 }
    }
    indoors.set(this.cell, out)
    return out
  }
  /** Per cell: metres of road that getting to a stop is worth. Worked out when first asked for, or ahead of time by asking. */
  far(stop: number) { return (this.known[stop] ??= this.flood(stop)) }
  private spot(c: number): Pt { return [X0 + (Math.floor(c / this.nz) + 0.5) * this.cell, Z0 + ((c % this.nz) + 0.5) * this.cell] }
  private at(x: number, z: number) { const i = Math.max(0, Math.min(this.nx - 1, Math.floor((x - X0) / this.cell))), j = Math.max(0, Math.min(this.nz - 1, Math.floor((z - Z0) / this.cell))); return i * this.nz + j }
  /** The open cell a spot belongs to, or one beside it when that one is taken. */
  private open(x: number, z: number, far: Float32Array) {
    const c = this.at(x, z)
    if (far[c] < Infinity) return c
    // hard against a wall or the edge of the grounds the cells close by may all be taken
    let best = c, least = Infinity
    for (let r = 1; r <= 8 && least === Infinity; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue
      const n = this.at(x + i * this.cell, z + j * this.cell), d = far[n] + Math.hypot(i, j) * this.cell
      if (d < least) { least = d; best = n }
    }
    return best
  }

  /** Whether a slanting move would slip through a thin wall: every cell it passes between must be free. */
  private shut(i: number, j: number, di: number, dj: number) {
    if (!di || !dj) return false
    const { cost, nz } = this, c = i * nz + j, x = c + Math.sign(di) * nz, z = c + Math.sign(dj), both = x + z - c
    return Math.abs(di) === Math.abs(dj) ? cost[x] === Infinity || cost[z] === Infinity : cost[both] === Infinity || cost[Math.abs(di) > 1 ? x : z] === Infinity
  }

  private flood(stop: number) {
    const { nx, nz, cost } = this, far = new Float32Array(nx * nz).fill(Infinity), { at, r } = this.track.stops[stop], steps = MOVES.map(([di, dj]) => Math.hypot(di, dj) * this.cell)
    // a heap in two flat rows, how far and which cell: one small list for each of them kept a phone busy clearing up
    let away = new Float32Array(nx * nz), cells = new Int32Array(nx * nz), size = 0
    const push = (d: number, c: number) => {
      if (size === away.length) { const a = new Float32Array(size * 2), b = new Int32Array(size * 2); a.set(away); b.set(cells); away = a; cells = b }
      let i = size++
      while (i) { const p = (i - 1) >> 1; if (away[p] <= d) break; away[i] = away[p]; cells[i] = cells[p]; i = p }
      away[i] = d; cells[i] = c
    }
    /** Fills the place at the top with the last one. */
    const drop = () => {
      const d = away[--size], c = cells[size]
      if (!size) return
      let i = 0
      for (;;) { let k = 2 * i + 1; if (k >= size) break; if (k + 1 < size && away[k + 1] < away[k]) k++; if (away[k] >= d) break; away[i] = away[k]; cells[i] = cells[k]; i = k }
      away[i] = d; cells[i] = c
    }
    for (let c = 0; c < far.length; c++) { if (cost[c] === Infinity) continue; const [x, z] = this.spot(c), d = Math.hypot(x - at[0], z - at[1]); if (d < r - 2) { far[c] = d * 0.01; push(far[c], c) } }
    while (size) {
      const d = away[0], c = cells[0], i = Math.floor(c / nz), j = c % nz
      drop()
      if (d > far[c]) continue
      for (let m = 0; m < MOVES.length; m++) {
        const di = MOVES[m][0], dj = MOVES[m][1], x = i + di, z = j + dj, n = x * nz + z
        if (x < 0 || z < 0 || x >= nx || z >= nz || cost[n] === Infinity || this.shut(i, j, di, dj)) continue
        // rounded as it is stored, or the same way would seem shorter each time it is found
        const e = Math.fround(d + steps[m] * (cost[c] + cost[n]) * 0.5)
        if (e < far[n]) { far[n] = e; push(e, n) }
      }
    }
    return far
  }

  /** What is still to come, in metres of road, for someone on the way to a stop. */
  left(x: number, z: number, stop: number) {
    if (stop >= this.track.stops.length) return 0
    let sum = this.far(stop)[this.open(x, z, this.far(stop))]
    for (let i = stop + 1; i < this.track.stops.length; i++) sum += this.far(i)[this.at(...this.track.stops[i - 1].at)]
    return sum
  }
  /** Metres of road to the next stop. */
  next(x: number, z: number, stop: number) { return stop < this.track.stops.length ? this.far(stop)[this.open(x, z, this.far(stop))] : 0 }

  /** Where to point someone: the farthest spot of the way ahead, up to most metres, with nothing solid in between. */
  aim(x: number, z: number, stop: number, most: number): Pt {
    const path = this.path(x, z, stop, most + 8)
    for (let d = most; d > 6; d -= 4) {
      const to = along(path, d), l = Math.hypot(to[0] - x, to[1] - z)
      let clear = true
      for (let t = 2; t < l && clear; t += 1.2) clear = room(x + ((to[0] - x) * t) / l, z + ((to[1] - z) * t) / l, 0.7, this.ram, this.track.laid) >= 0.7
      if (clear) return to
    }
    return along(path, 6)
  }

  /** Spots along the quickest way from here, on through the stops, for about that many metres. */
  path(x: number, z: number, stop: number, metres: number): Pt[] {
    const out: Pt[] = [[x, z]]
    if (stop >= this.track.stops.length) return out
    let c = this.open(x, z, this.far(stop)), gone = 0
    while (gone < metres) {
      const far = this.far(stop), i = Math.floor(c / this.nz), j = c % this.nz
      if (far[c] < 0.2) { if (++stop >= this.track.stops.length) break; continue }
      let best = c, least = Infinity
      for (const [di, dj] of MOVES) { const p = i + di, q = j + dj, n = p * this.nz + q; if (p < 0 || q < 0 || p >= this.nx || q >= this.nz || far[n] === Infinity) continue; if (this.shut(i, j, di, dj)) continue; const v = far[n] + Math.hypot(di, dj) * this.cell * (this.cost[c] + this.cost[n]) * 0.5; if (v < least) { least = v; best = n } }
      if (best === c || least === Infinity) break
      const p = this.spot(best), l = out[out.length - 1]
      gone += Math.hypot(p[0] - l[0], p[1] - l[1]); out.push(p); c = best
    }
    return out
  }
}
/** The spot that lies so many metres along a path, between its points. */
export const along = (p: Pt[], metres: number): Pt => {
  for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (metres <= l) { const f = metres / l; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f] } metres -= l }
  return p[p.length - 1]
}
