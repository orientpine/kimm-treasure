import { campus, type Pt } from './campus'
import { onCourse } from './course-clear'
import beds from './roadbed.json'

/** Metres between two samples of a road's centre line, about. */
export const STEP = 2
/** Grass beside the road that slows a kart but does not stop it. */
export const SHOULDER = 3.5
export type Ramp = { at: number; long: number; high: number }
/** One slice of the road: centre, height of the bed, half width, how far from the centre a kart can get at all, unit vector along it, how sharply it bends (1/m, left is positive), and whether it is earth. */
export type Slice = { x: number; z: number; y: number; w: number; edge: number; dx: number; dz: number; bend: number; soil: boolean }
/** One of the roads that lead to a stop: a run of slices, step metres apart. */
export type Way = { leg: number; name: string; from: number; to: number; step: number }
/** The stretch up to a stop. start and length measure progress, the same for every way. */
export type Leg = { to: string; ways: Way[]; start: number; length: number }
/** laps: how many stops there are, the finish being the last. wide: the half width each slice was drawn with, before walls narrowed it. owner: the way a slice belongs to. twins: slices of the other ways to the same stop that share its road, where one can still change one's mind. */
export type Track = { id: string; name: string; laps: number; line: Slice[]; wide: number[]; length: number; ways: Way[]; legs: Leg[]; owner: number[]; twins: number[][]; ramps: Ramp[]; boxes: number[] }

const len = (x: number, z: number) => Math.sqrt(x * x + z * z)
const milli = (v: number) => Math.round(v * 1000) / 1000
type Spot = [number, number, number, number]

/** The slice j further on. pick says which way to take after the next stop. */
export const on = (t: Track, i: number, j: number, pick?: (leg: number) => number): number => {
  let w = t.ways[t.owner[i]]
  i += j
  while (i > w.to) { const leg = t.legs[w.leg + 1]; if (!leg) return w.to; const v = leg.ways[pick?.(w.leg + 1) ?? 0] ?? leg.ways[0]; i = v.from + (i - w.to - 1); w = v }
  while (i < w.from) { const leg = t.legs[w.leg - 1]; if (!leg) return w.from; const v = leg.ways[0]; i = v.to - (w.from - i - 1); w = v }
  return i
}

/** Points about a metre apart, each with its half width and whether it is earth. */
const dense = (p: Pt[], half: number, soil = false): Spot[] => {
  const out: Spot[] = []
  for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1], [c, d] = p[i], n = Math.max(1, Math.round(len(c - a, d - b))); for (let k = 0; k < n; k++) out.push([a + ((c - a) * k) / n, b + ((d - b) * k) / n, half, Number(soil)]) }
  const e = p[p.length - 1]
  out.push([e[0], e[1], half, Number(soil)])
  return out
}
const nearest = (l: Spot[], q: Pt) => { let b = 0, d = Infinity; l.forEach((p, i) => { const e = len(p[0] - q[0], p[1] - q[1]); if (e < d) { d = e; b = i } }); return b }
const real = (i: number, keep: (p: Pt) => boolean) => campus.roads[i].pts.filter(keep)
/** Where the map data runs a road through the corner of a building or the fence, it is moved over by the few metres that takes. */
const MOVED: Record<number, Pt[]> = {
  0: [...real(0, p => p[0] < 150), [165, -51.5], [203, -56.5], [237, -61], [234, -80]],
  1: [[-110, 107], [-127, 84], [-140, 64], [-148, 53.5], [-156, 42], ...real(1, p => p[0] < -160)],
  9: [[-12, -57.6], [4, -61.5], [18, -65], [40, -72.5], [66, -84], [85, -91], [102, -97], [116.5, -101.8], [130, -106]],
  10: [[154, -48], [144, -76], [130, -106], [122, -128], [115, -145], [103, -178], [97, -196], [90, -214], [84, -240]],
  13: [[237, -61], [234, -80], [236, -95], ...real(13, p => p[1] < -110 && p[1] > -232), [186, -240], [173, -282], [162, -300]],
}
/** Real roads are as wide as they are, within what eight karts can live with. */
const roads = campus.roads.map((r, i) => dense(MOVED[i] ?? r.pts, Math.max(4.6, Math.min(6, r.w / 2))))
/** A stretch of campus road number i between two places. */
const along = (i: number, a: Pt, b: Pt) => { const l = roads[i], x = nearest(l, a), y = nearest(l, b); return x <= y ? l.slice(x, y + 1) : l.slice(y, x + 1).reverse() }

/** Rounds the corners off; the two ends stay where they are. */
const round = (p: Spot[], reach: number) => {
  let q = p
  for (let k = 0; k < 3; k++) q = q.map((c, i): Spot => { const r = Math.min(reach, i, q.length - 1 - i); let x = 0, z = 0, w = 0; for (let j = -r; j <= r; j++) { x += q[i + j][0]; z += q[i + j][1]; w += q[i + j][2] } const n = 2 * r + 1; return [x / n, z / n, w / n, c[3]] })
  return q
}
const cut = (p: Spot[]) => {
  const run = [0]
  for (let i = 1; i < p.length; i++) run.push(run[i - 1] + len(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const total = run[run.length - 1], count = Math.round(total / STEP), out: Spot[] = []
  for (let i = 0, j = 0; i < count; i++) { const s = (i / count) * total; while (run[j + 1] < s) j++; const a = p[j], b = p[j + 1], f = (s - run[j]) / (run[j + 1] - run[j] || 1); out.push([milli(a[0] + (b[0] - a[0]) * f), milli(a[1] + (b[1] - a[1]) * f), milli(a[2] + (b[2] - a[2]) * f), a[3]]) }
  return { spots: out, step: total / count }
}

type Plan = { to: string; ways: [string, Spot[][]][] }[]
/** Lays the ways to each stop end to end. Only + - * / and sqrt are used, so every browser and the server get the same roads. How far the walls and the land let them go is surveyed beforehand by tools/roadbed.ts. */
const build = (id: 'campus', name: string, plan: Plan, ramps: [number, number, number, number, number][], boxes: [number, number, number][]): Track => {
  const line: Slice[] = [], wide: number[] = [], owner: number[] = [], ways: Way[] = [], legs: Leg[] = []
  for (const [leg, { to, ways: some }] of plan.entries()) {
    const mine = some.map(([title, parts]) => {
      const { spots, step } = cut(round(parts.flat(), 6)), from = line.length, bed = (beds as Record<string, number[][]>)[id] ?? []
      for (const [x, z, w, soil] of spots) { const [edge, y] = bed[line.length] ?? [99, 0]; owner.push(ways.length); wide.push(w); line.push({ x, z, y, w: Math.min(w, edge - 0.4), edge, dx: 1, dz: 0, bend: 0, soil: soil === 1 }) }
      const way = { leg, name: title, from, to: line.length - 1, step }
      ways.push(way)
      return way
    })
    const before = legs[legs.length - 1]
    legs.push({ to, ways: mine, start: before ? before.start + before.length : 0, length: Math.min(...mine.map(w => (w.to - w.from + 1) * w.step)) })
  }
  const last = legs[legs.length - 1], t: Track = { id, name, laps: legs.length - 1, line, wide, length: last.start, ways, legs, owner, twins: [], ramps: [], boxes: [] }
  const dir = line.map((_, i): Pt => { const w = ways[owner[i]], a = line[i === w.from ? i : i - 1], b = line[i === w.to ? i : i + 1], l = len(b.x - a.x, b.z - a.z); return [(b.x - a.x) / l, (b.z - a.z) / l] })
  line.forEach((s, i) => { const a = dir[on(t, i, -2)], b = dir[on(t, i, 2)]; s.dx = dir[i][0]; s.dz = dir[i][1]; s.bend = -(a[0] * b[1] - a[1] * b[0]) / (4 * STEP) })
  t.twins = line.map((s, i) => {
    const w = ways[owner[i]], out: number[] = []
    for (const v of legs[w.leg].ways) {
      if (v === w) continue
      let best = -1, d = Infinity
      for (let j = v.from; j <= v.to; j++) { const e = len(line[j].x - s.x, line[j].z - s.z); if (e < d && s.dx * line[j].dx + s.dz * line[j].dz > -0.3) { d = e; best = j } }
      if (best >= 0 && d < s.w + line[best].w + 2) out.push(best)
    }
    return out
  })
  const place = (leg: number, way: number, part: number) => { const w = legs[leg].ways[way]; return w.from + Math.round((w.to - w.from) * part) }
  t.ramps = ramps.map(([leg, way, part, long, high]) => ({ at: place(leg, way, part), long, high }))
  t.boxes = boxes.map(([leg, way, part]) => place(leg, way, part))
  return t
}

const START: Pt = [-231, 163], GATE: Pt = [-190, 149], A: Pt = [-110, 107], B: Pt = [-156, 42], L5: Pt = [-72, -71], J: Pt = [-72, 83], MAIN: Pt = [45, 3], M: Pt = [22, -66], N: Pt = [130, -106], P: Pt = [154, -48], EAST: Pt = [234, -80], S5: Pt = [236, -95], Q: Pt = [122, -130], R: Pt = [222, -151], S7: Pt = [97, -196], T: Pt = [193, -223], W: Pt = [84, -240], BED: Pt = [143, -299], V: Pt = [162, -300], UP: Pt = [99, 152], DORM: Pt = [36, 212]
// three stretches people walk that the map data lacks
const LAWN = () => dense([L5, [-56, -76], [-41, -71], [-26, -61], [-12, -57.6]], 4.8), EARTH = () => dense([W, [90, -252], [100, -266], [119, -283], BED], 5, true), HILL = () => dense([UP, [98, 170], [85, 180], [70, 185], [56, 194], DORM], 4.8)

export const tracks: Track[] = [
  build('campus', '캠퍼스 일주', [
    { to: 'L4·L5동', ways: [['큰길', [along(0, START, A), along(1, A, B), along(4, B, L5)]]] },
    { to: 'S5동', ways: [['본관 앞 큰길', [LAWN(), along(9, [-12, -57.6], M), along(8, M, MAIN), along(0, MAIN, EAST), along(13, EAST, S5)]], ['S동 사잇길', [LAWN(), along(9, [-12, -57.6], N), along(10, N, P), along(0, P, EAST), along(13, EAST, S5)]]] },
    { to: 'S7동', ways: [['S5동과 S6동 사이', [along(13, S5, R), along(11, R, Q), along(10, Q, S7)]], ['S7동과 S8동 사이', [along(13, S5, T), along(12, T, S7)]]] },
    { to: '테스트베드', ways: [['흙길', [along(10, S7, W), EARTH()]]] },
    { to: '본관', ways: [['동쪽 큰길', [dense([BED, V], 5, true), along(13, V, EAST), along(0, EAST, MAIN)]], ['S동 가운데길', [dense([BED, V], 5, true), along(13, V, T), along(12, T, S7), along(10, S7, P), along(0, P, MAIN)]], ['S2동과 S3동 사이', [dense([BED, V], 5, true), along(13, V, R), along(11, R, Q), along(10, Q, N), along(9, N, M), along(8, M, MAIN)]]] },
    { to: '기숙사 언덕', ways: [['언덕길', [along(16, MAIN, UP), HILL()]]] },
    { to: '정문', ways: [['내리막', [along(17, DORM, J), along(0, J, GATE)]]] },
    // room to roll out behind the finish
    { to: '', ways: [['', [along(0, GATE, START)]]] },
  ], [[1, 1, 0.368, 5, 0.85], [6, 0, 0.32, 5, 0.85]], [[0, 0, 0.45], [1, 0, 0.12], [1, 0, 0.72], [1, 1, 0.3], [2, 0, 0.45], [2, 1, 0.8], [3, 0, 0.55], [4, 0, 0.5], [4, 1, 0.38], [4, 2, 0.75], [5, 0, 0.45], [6, 0, 0.45]]),
]
export const track = (id: string) => tracks.find(t => t.id === id) ?? tracks[0]

/** Everything in the way is moved off the road before the campus is built; buildings must already be clear of it. */
export const clearRoad = (t: Track) => {
  const free = (x: number, z: number, room: number) => t.line.every(s => len(s.x - x, s.z - z) > s.w + room)
  // the lawn asks for every blade, so the answer is kept on a one-metre grid
  const known = new Map<number, boolean>()
  onCourse.at = (x, z) => {
    const key = Math.round(x) * 4096 + Math.round(z)
    let is = known.get(key)
    if (is === undefined) known.set(key, is = !free(Math.round(x), Math.round(z), 1.2))
    return is
  }
  campus.trees = campus.trees.filter(([x, z]) => free(x, z, SHOULDER))
  campus.cars = campus.cars.filter(([x, z]) => free(x, z, SHOULDER + 2))
}
