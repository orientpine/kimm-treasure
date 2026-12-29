import { campus, edgeDist, heightAt, type Pt } from './campus'
import { posts } from './obstacles'

/** Metres between two samples of a track's centre line. */
export const STEP = 2
/** Grass beside the road that slows a kart but does not stop it. */
export const SHOULDER = 3.5
export type Ramp = { at: number; long: number; high: number }
/** Steepest climb or drop of the built-up road bed; the land itself falls away much faster in places. */
const SLOPE = 0.15
/** One slice of the road: centre, height of the bed, half width, how far from the centre a kart can get at all, unit vector along it, and how sharply it bends (1/m, left is positive). */
export type Slice = { x: number; z: number; y: number; w: number; edge: number; dx: number; dz: number; bend: number }
export type Track = { id: string; name: string; laps: number; line: Slice[]; length: number; ramps: Ramp[]; boxes: number[]; dirt?: [number, number] }

const near = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
const len = (x: number, z: number) => Math.sqrt(x * x + z * z)
const milli = (v: number) => Math.round(v * 1000) / 1000

/** Distance from a point to the nearest wall or post, less half a kart. */
const free = (x: number, z: number) => Math.min(...campus.buildings.map(b => edgeDist(x, z, b.poly) - 1), edgeDist(x, z, campus.bound) - 0.6, ...posts().map(p => len(p[0] - x, p[1] - z) - 1.4))

/** Closed smooth curve through the points, cut into equal steps. Only + - * / and sqrt are used, so every browser and the server get the same road. */
const build = (id: string, name: string, laps: number, pts: [number, number, number][], ramps: Ramp[], boxes: number[], dirt?: [number, number]): Track => {
  const fine: [number, number, number][] = [], n = pts.length
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map(k => pts[(i + k + n) % n])
    for (let k = 0; k < 24; k++) { const t = k / 24; fine.push([near(a[0], b[0], c[0], d[0], t), near(a[1], b[1], c[1], d[1], t), near(a[2], b[2], c[2], d[2], t)]) }
  }
  const run = [0]
  for (let i = 1; i <= fine.length; i++) { const p = fine[i - 1], q = fine[i % fine.length]; run.push(run[i - 1] + len(q[0] - p[0], q[1] - p[1])) }
  const total = run[fine.length], count = Math.round(total / STEP), at: Pt[] = [], wide: number[] = []
  for (let i = 0, j = 0; i < count; i++) {
    const s = (i / count) * total
    while (run[j + 1] < s) j++
    const p = fine[j], q = fine[(j + 1) % fine.length], t = (s - run[j]) / (run[j + 1] - run[j])
    at.push([milli(p[0] + (q[0] - p[0]) * t), milli(p[1] + (q[1] - p[1]) * t)]); wide.push(milli(p[2] + (q[2] - p[2]) * t))
  }
  const dir = at.map((_, i): Pt => { const a = at[(i - 1 + count) % count], b = at[(i + 1) % count], l = len(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] })
  const line = at.map(([x, z], i): Slice => {
    const a = dir[(i - 2 + count) % count], b = dir[(i + 2) % count]; const edge = milli(Math.min(wide[i] + SHOULDER, free(x, z)))
    return { x, z, y: 0, w: Math.min(wide[i], edge - 0.4), edge, dx: dir[i][0], dz: dir[i][1], bend: -(a[0] * b[1] - a[1] * b[0]) / (4 * STEP) }
  })
  // the bed is never below the land: from every high spot it comes down no steeper than SLOPE, then the corners are rounded off
  const land = line.map(s => Math.max(...[-1, -0.5, 0, 0.5, 1].map(o => heightAt(s.x - s.dz * o * (s.edge + 1), s.z + s.dx * o * (s.edge + 1)))) + 0.05)
  const top = land.map((_, i) => { let h = -99; for (let j = -40; j <= 40; j++) h = Math.max(h, land[(i + j + count) % count] - Math.abs(j) * STEP * SLOPE); return h })
  line.forEach((s, i) => { let sum = 0; for (let j = -5; j <= 5; j++) sum += top[(i + j + count) % count]; s.y = milli(Math.max(sum / 11, land[i])) })
  return { id, name, laps, line, length: total, ramps, boxes, dirt }
}

export const tracks: Track[] = [
  build('short', '본관 한 바퀴', 3, [
    [-206.4, 153.2, 5.8], [-180, 144, 6.5], [-150, 133, 6.5], [-120, 111, 6.5], [-85, 88, 6.5], [-45, 56, 6.5], [0, 27, 6.5], [31, 10, 6.2],
    [43, -8, 5.8], [36, -32, 5.2], [28, -48, 5], [18, -58, 4.8], [4, -61, 4.8], [-12, -57.6, 4.8], [-26, -61, 5], [-41, -71, 5], [-56, -76, 5],
    [-71, -68, 4.8], [-85, -54.5, 4.8], [-100, -38, 5], [-116.5, -17.6, 5], [-126.5, 2, 5], [-137, 20.8, 5], [-149, 34.3, 5], [-163, 47.5, 5], [-184, 63.5, 5], [-209, 81, 5],
    [-227, 104, 5.4], [-235, 130, 5.8], [-229, 151, 6],
  ], [{ at: 100, long: 5, high: 0.85 }, { at: 262, long: 5, high: 0.85 }], [62, 138, 242, 312]),
  build('long', '언덕과 흙길', 2, [
    [-132, 77, 5], [-120, 95, 5.2], [-103, 100, 5.4], [-84, 92, 5.4], [-68, 95, 5], [-50, 115, 4.8], [-28, 142, 4.8], [-13, 173, 4.8], [2, 203, 4.8], [22, 216, 5], [44, 211, 5], [62, 193, 5], [82, 181, 5],
    [100, 172, 5], [102, 154, 5], [90, 137, 5], [81, 116, 5], [80, 96, 5], [83, 76, 5], [74, 56, 5], [58, 33, 5], [52, 13, 5.4], [66, -6, 6], [95, -25, 6.2], [130, -41, 6.2], [165, -49, 6.2], [205, -51, 6], [230, -62, 5.6],
    [236, -88, 5.4], [226, -122, 5.4], [206, -180, 5.4], [186, -240, 5.4], [172, -285, 5.2], [158, -310, 5.2], [138, -308, 5], [114, -288, 5], [92, -266, 5], [80, -243, 5.2], [88, -214, 5.2], [102, -178, 5.2], [116, -138, 5.2],
    [117, -112, 5], [98, -99, 5], [60, -85, 5], [28, -72, 4.8], [4, -61.5, 4.8], [-12, -57.6, 4.8], [-26, -61, 5], [-41, -71, 5], [-56, -76, 5], [-71, -68, 4.8], [-85, -54.5, 4.8], [-100, -38, 5], [-116.5, -17.6, 5], [-126.5, 2, 5], [-136, 22, 5], [-142, 48, 5],
  ], [{ at: 286, long: 5, high: 0.85 }, { at: 497, long: 5, high: 0.85 }, { at: 748, long: 5, high: 0.85 }], [62, 222, 336, 432, 566, 646, 728], [478, 540]),
]
export const track = (id: string) => tracks.find(t => t.id === id) ?? tracks[0]

/** Whether a spot lies on the race course, for lamps, hedges and grass that are placed by rule rather than listed. */
export const onCourse = { at: (_x: number, _z: number) => false }
/** Everything in the way is moved off the road before the campus is built; buildings must already be clear of it. */
export const clearRoad = (t: Track) => {
  const free = (x: number, z: number, room: number) => t.line.every(s => len(s.x - x, s.z - z) > s.w + room)
  // the lawn asks for every blade, so the answer is kept on a one-metre grid
  const known = new Map<number, boolean>()
  onCourse.at = (x, z) => {
    const key = Math.round(x) * 4096 + Math.round(z)
    let on = known.get(key)
    if (on === undefined) known.set(key, on = !free(Math.round(x), Math.round(z), 1.2))
    return on
  }
  campus.trees = campus.trees.filter(([x, z]) => free(x, z, SHOULDER))
  campus.cars = campus.cars.filter(([x, z]) => free(x, z, SHOULDER + 2))
}

export const profile = (t: Track) => t.line.map(s => s.y)
