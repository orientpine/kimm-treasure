import { campus, yardAt, type Pt } from './campus'
import type { Laid } from './course'
import { outlines, posts } from './obstacles'
import sheet from './paved.json'

/** What a machine meets anywhere on the campus: tarmac or soft ground underneath, and the things that are really there in its way. Only + - * /, comparisons and Math.sqrt decide, as in kart.ts. */
const soft = (() => { const { runs, nx, nz } = sheet, out = new Uint8Array(nx * nz); let at = 0, paved = 0; for (const n of runs) { out.fill(paved, at, at + n); at += n; paved = 1 - paved } return out })()
/** Road, car park or paving, as painted; everything else is grass or earth. */
export const paved = (x: number, z: number) => { const i = Math.floor(x - sheet.x0), j = Math.floor(z - sheet.z0); return i >= 0 && j >= 0 && i < sheet.nx && j < sheet.nz && soft[j * sheet.nx + i] === 1 }

/** open: the edge of the grounds where no fence stands, which turns a machine round instead of stopping it. */
type Wall = { ax: number; az: number; bx: number; bz: number; open: boolean }
type Post = { x: number; z: number; r: number
  /** Which parked car it belongs to, or -1. */
  car: number }
const CELL = 4, X0 = -320, Z0 = -400, NX = 160, NZ = 190, REACH = 4.5
const walls: Wall[][] = Array.from({ length: NX * NZ }, () => []), poles: Post[][] = Array.from({ length: NX * NZ }, () => [])
const near = (w: Wall, x: number, z: number): Pt => { const dx = w.bx - w.ax, dz = w.bz - w.az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - w.ax) * dx + (z - w.az) * dz) / l)) : 0; return [w.ax + dx * t, w.az + dz * t] }
const span = (a: number, b: number, o: number, n: number) => [Math.max(0, Math.floor((Math.min(a, b) - REACH - o) / CELL)), Math.min(n - 1, Math.floor((Math.max(a, b) + REACH - o) / CELL))]
const wall = (a: Pt, b: Pt, open = false) => {
  const w = { ax: a[0], az: a[1], bx: b[0], bz: b[1], open }, [i0, i1] = span(a[0], b[0], X0, NX), [j0, j1] = span(a[1], b[1], Z0, NZ), most = REACH + CELL * 0.71
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const x = X0 + (i + 0.5) * CELL, z = Z0 + (j + 0.5) * CELL, [nx, nz] = near(w, x, z); if ((nx - x) * (nx - x) + (nz - z) * (nz - z) < most * most) walls[i * NZ + j].push(w) }
}
const post = (x: number, z: number, r: number, car = -1) => { const [i0, i1] = span(x, x, X0, NX), [j0, j1] = span(z, z, Z0, NZ); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) poles[i * NZ + j].push({ x, z, r, car }) }

for (const b of [...campus.buildings, ...campus.neighbours]) b.poly.forEach((a, i) => wall(a, b.poly[(i + 1) % b.poly.length]))
for (const [s0, s1, t0, t1] of Object.values(campus.yard.parts)) { const c = [yardAt(s0, t0), yardAt(s1, t0), yardAt(s1, t1), yardAt(s0, t1)]; c.forEach((a, i) => wall(a, c[(i + 1) % 4])) }
// trees are only there to look at: a trunk is thin, easily missed, and hitting one felt like bad luck
// rounded, because the angles behind them may differ in the last digit from browser to browser
for (const [x, z] of posts()) post(Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000, 0.5)
for (const p of outlines()) p.forEach((a, i) => wall(a, p[(i + 1) % p.length]))
// a parked car is three circles in a row
for (const [n, [x, z, a]] of campus.cars.entries()) { const c = Math.round(Math.sin(a) * 1000) / 1000, s = Math.round(Math.cos(a) * 1000) / 1000; for (const o of [-1.35, 0, 1.35]) post(x - c * o, z - s * o, 0.95, n) }
// the fence is drawn all round except near the gate and where roads leave
campus.bound.forEach((a, i) => {
  const b = campus.bound[(i + 1) % campus.bound.length], n = Math.ceil(Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])) / 2.5), at = (k: number): Pt => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]
  for (let k = 0; k < n; k++) {
    const p = at(k), q = at(k + 1), x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, gx = x - campus.gate[0], gz = z - campus.gate[1]
    wall(p, q, gx * gx + gz * gz < 62 * 62 || campus.roads.some(r => r.pts.some((c, j) => { const e = r.pts[j + 1]; if (!e) return false; const [nx, nz] = near({ ax: c[0], az: c[1], bx: e[0], bz: e[1], open: false }, x, z), d = r.w / 2 + 1.2; return (nx - x) * (nx - x) + (nz - z) * (nz - z) < d * d })))
  }
})

/** Calls hit for everything closer than r: the way out, how deep it is in, and whether it is the open edge of the grounds. ram: parked cars do not count. */
export const touch = (x: number, z: number, r: number, hit: (nx: number, nz: number, deep: number, open: boolean) => void, ram = false, laid?: Laid) => {
  laid?.touch(x, z, r, (nx, nz, deep) => hit(nx, nz, deep, false), ram)
  const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL)
  if (i < 0 || j < 0 || i >= NX || j >= NZ) return
  for (const w of walls[i * NZ + j]) { const [px, pz] = near(w, x, z), nx = x - px, nz = z - pz, d2 = nx * nx + nz * nz; if (d2 < r * r && d2 > 1e-9) { const d = Math.sqrt(d2); hit(nx / d, nz / d, r - d, w.open) } }
  for (const p of poles[i * NZ + j]) { if (p.car >= 0 && (ram || laid?.gone.has(p.car))) continue; const nx = x - p.x, nz = z - p.z, R = r + p.r, d2 = nx * nx + nz * nz; if (d2 < R * R && d2 > 1e-9) { const d = Math.sqrt(d2); hit(nx / d, nz / d, R - d, false) } }
}
/** How much room there is round a spot, up to most metres. */
export const room = (x: number, z: number, most: number, ram = false, laid?: Laid) => { let least = most; touch(x, z, most, (_x, _z, deep) => { least = Math.min(least, most - deep) }, ram, laid); return least }
