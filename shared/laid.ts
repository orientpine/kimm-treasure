import type { Laid } from './course'

/** What stands on the way in one race among friends. */
export type Block = { kind: 'car' | 'fence' | 'cone'; x: number; z: number
  /** Direction it lies along, and how long a fence is. */
  a: number; long: number }
/** Laid cars are numbered on from here, after the parked ones of the campus. */
export const FIRST = 1000
const CELL = 8
type Bit = { ax: number; az: number; bx: number; bz: number; r: number; car: number }

/** Cars are three circles in a row, fences lines and cones small circles, all found by the square they stand in. */
export const lay = (blocks: Block[], gone: Iterable<number> = []): Laid => {
  const cells = new Map<number, Bit[]>(), away = new Set(gone), key = (i: number, j: number) => (i + 500) * 1000 + j + 500
  const add = (b: Bit) => { for (let i = Math.floor((Math.min(b.ax, b.bx) - 6) / CELL); i <= Math.floor((Math.max(b.ax, b.bx) + 6) / CELL); i++) for (let j = Math.floor((Math.min(b.az, b.bz) - 6) / CELL); j <= Math.floor((Math.max(b.az, b.bz) + 6) / CELL); j++) { const k = key(i, j); cells.set(k, [...(cells.get(k) ?? []), b]) } }
  blocks.forEach((b, n) => {
    const c = Math.cos(b.a), s = Math.sin(b.a)
    if (b.kind === 'car') for (const o of [-1.35, 0, 1.35]) add({ ax: b.x + c * o, az: b.z + s * o, bx: b.x + c * o, bz: b.z + s * o, r: 0.95, car: FIRST + n })
    else if (b.kind === 'cone') add({ ax: b.x, az: b.z, bx: b.x, bz: b.z, r: 0.3, car: -1 })
    else add({ ax: b.x - (c * b.long) / 2, az: b.z - (s * b.long) / 2, bx: b.x + (c * b.long) / 2, bz: b.z + (s * b.long) / 2, r: 0.15, car: -1 })
  })
  return { gone: away, touch: (x, z, r, hit, ram) => {
    for (const b of cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      if (b.car >= 0 && (ram || away.has(b.car))) continue
      const dx = b.bx - b.ax, dz = b.bz - b.az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - b.ax) * dx + (z - b.az) * dz) / l)) : 0, nx = x - b.ax - dx * t, nz = z - b.az - dz * t, R = r + b.r, d2 = nx * nx + nz * nz
      if (d2 < R * R && d2 > 1e-9) { const d = Math.sqrt(d2); hit(nx / d, nz / d, R - d) }
    }
  } }
}
