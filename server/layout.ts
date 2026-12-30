import { campus, edgeDist, inPoly, type Pt } from '../shared/campus'
import { SOLO, type Laid, type Stop } from '../shared/course'
import { trackOf, type Plan } from '../shared/duel'
import { lay, type Block } from '../shared/laid'
import { paved, room } from '../shared/land'
import { along, Ways } from '../shared/way'

export { trackOf }

/** Half the width of a machine and a hand's breadth more: what every way through must leave on both sides. */
export const FIT = 1.3
/** Metres of road a race should have, as parts of the course against the clock, which takes an ordinary driver a good hundred seconds. */
const SHORT = 0.82, LONG = 1.12
const R = 11

const inside = (x: number, z: number) => campus.buildings.some(b => inPoly(x, z, b.poly))
/** Places people know, each with open tarmac in front. */
const PLACES: Stop[] = (() => {
  const out: Stop[] = [], add = (name: string, [x, z]: Pt) => {
    let best: Pt | null = null, least = 34
    for (let i = -34; i <= 34; i += 2) for (let j = -34; j <= 34; j += 2) { const p = x + i, q = z + j, d = Math.hypot(i, j); if (d < least && paved(p, q) && !inside(p, q) && room(p, q, 4) >= 3.6) { least = d; best = [p, q] } }
    if (best && !out.some(o => o.name === name || Math.hypot(o.at[0] - best![0], o.at[1] - best![1]) < 40)) out.push({ name, at: best, r: R })
  }
  for (const s of SOLO.stops) add(s.name, s.at)
  for (const b of campus.buildings) if (b.code && b.door) add(`${b.code}동`, b.door)
  return out
})()
const base = new Ways(2, 2, false, { start: SOLO.start, stops: PLACES })
/** Ways to all places are worked out one by one while nobody waits for them. */
export const warm = function* () { for (let i = 0; i < PLACES.length; i++) { base.far(i); yield i } }
const FULL = new Ways(2, 2).left(...SOLO.start.at, 0)

/** Whether a machine still gets from one spot to the other near something just laid, looked at in half metres. */
export const passable = (from: Pt, to: Pt, laid: Laid) => {
  const S = 0.5, x0 = Math.min(from[0], to[0]) - 14, z0 = Math.min(from[1], to[1]) - 14, nx = Math.ceil((Math.abs(from[0] - to[0]) + 28) / S), nz = Math.ceil((Math.abs(from[1] - to[1]) + 28) / S)
  const seen = new Uint8Array(nx * nz), at = (p: Pt) => Math.round((p[0] - x0) / S) * nz + Math.round((p[1] - z0) / S), goal = at(to), queue = [at(from)]
  while (queue.length) {
    const c = queue.pop()!
    if (c === goal) return true
    const i = Math.floor(c / nz), j = c % nz
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = i + di, q = j + dj, n = p * nz + q
      if (p < 0 || q < 0 || p >= nx || q >= nz || seen[n]) continue
      seen[n] = 1
      if (n === goal || room(x0 + p * S, z0 + q * S, FIT, false, laid) >= FIT) queue.push(n)
    }
  }
  return false
}

/** Start lines: straight pieces of road with place for four, two by two. */
const LINES = (() => {
  const out: { at: Pt; face: Pt; slots: Pt[] }[] = []
  for (const r of campus.roads) if (r.w >= 6) for (let i = 1; i < r.pts.length; i++) for (const way of [1, -1]) {
    const [a, b] = way > 0 ? [r.pts[i - 1], r.pts[i]] : [r.pts[i], r.pts[i - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < 1) continue
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, slots = [[0, -1.7], [0, 1.7], [-5, -1.7], [-5, 1.7]].map(([f, s]): Pt => [a[0] + dx * f - dz * s, a[1] + dz * f + dx * s])
    if (slots.every(p => inPoly(...p, campus.bound) && edgeDist(...p, campus.bound) > 8 && paved(...p) && room(...p, 1.5) >= 1.5 && !inside(...p)) && [6, 12, 18, 24].every(f => room(a[0] + dx * f, a[1] + dz * f, 2.6) >= 2.6 && paved(a[0] + dx * f, a[1] + dz * f))) out.push({ at: a, face: [Math.round(dx * 1e6) / 1e6, Math.round(dz * 1e6) / 1e6], slots })
  }
  return out
})()

/** Makes up a course: where it starts, which places it passes, and what stands in the way. There is always a way through for every machine, without pushing anything aside. */
export const plan = (luck: () => number = Math.random): Plan => {
  const any = <T,>(list: readonly T[]) => list[Math.floor(luck() * list.length)], between = (a: number, b: number) => a + luck() * (b - a)
  let line = LINES[0], order: number[] = [], near: { line: typeof line; order: number[]; off: number } | null = null, found = false
  for (let tries = 0; tries < 4000; tries++) {
    line = any(LINES); order = []
    let x = line.at[0] + line.face[0] * 10, z = line.at[1] + line.face[1] * 10, metres = 0
    const legs = 4 + Math.floor(luck() * 3)
    while (order.length < legs) {
      const next = any(PLACES.map((_, i) => i).filter(i => !order.includes(i)).map(i => ({ i, d: base.next(x, z, i) })).filter(p => p.d > 110 && p.d < 420))
      if (!next) break
      order.push(next.i); metres += next.d; [x, z] = PLACES[next.i].at
      if (metres > FULL * LONG) break
    }
    // the first way must lead on, not back through everybody behind
    const first = order.length ? base.path(line.at[0] + line.face[0] * 6, line.at[1] + line.face[1] * 6, order[0], 26) : [], to = along(first.length > 1 ? first : [line.at, line.at], 20), on = (to[0] - line.at[0]) * line.face[0] + (to[1] - line.at[1]) * line.face[1]
    if (order.length < 4 || on <= 14) continue
    if (metres > FULL * SHORT && metres < FULL * LONG) { found = true; break }
    const off = metres < FULL ? FULL * SHORT - metres : metres - FULL * LONG
    if (!near || off < near.off) near = { line, order, off }
  }
  // a little too long or too short is still a race; nothing to drive at all is none
  if (!found) { if (!near) throw new Error('no course found'); ({ line, order } = near) }
  const stops = order.map(i => PLACES[i]), blocks: Block[] = [], gone = campus.cars.flatMap((_, i) => (luck() < 0.4 ? [i] : []))
  // along the way, a stretch at a time
  const spots: { p: Pt; d: Pt }[] = []
  let [x, z] = [line.at[0] + line.face[0] * 34, line.at[1] + line.face[1] * 34], before: Pt = [x, z]
  for (const i of order) {
    const path = base.path(x, z, i, base.next(x, z, i) + 4)
    for (let s = 24, l = path.reduce((n, p, j) => (j ? n + Math.hypot(p[0] - path[j - 1][0], p[1] - path[j - 1][1]) : 0), 0); s < l - 26; s += between(42, 74)) {
      const p = along(path, s), q = along(path, s + 5), o = along(path, s - 5), n = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1
      if (Math.hypot(p[0] - before[0], p[1] - before[1]) > 38 && paved(...p)) { spots.push({ p, d: [(q[0] - o[0]) / n, (q[1] - o[1]) / n] }); before = p }
    }
    [x, z] = PLACES[i].at
  }
  for (const { p, d } of spots) {
    if (stops.some(s => Math.hypot(s.at[0] - p[0], s.at[1] - p[1]) < 24) || Math.hypot(line.at[0] - p[0], line.at[1] - p[1]) < 32 || spots.some(o => o.p !== p && Math.hypot(o.p[0] - p[0], o.p[1] - p[1]) < 30 && blocks.some(b => Math.hypot(b.x - o.p[0], b.z - o.p[1]) < 12))) continue
    const side = (s: number): Pt => [p[0] - d[1] * s, p[1] + d[0] * s], reach = (way: number) => { let s = 0; while (s < 9 && room(...side(way * (s + 0.5)), 0.4) >= 0.4 && (paved(...side(way * (s + 0.5))) || paved(...side(way * Math.max(0, s - 2))))) s += 0.5; return s }
    const left = -reach(-1), right = reach(1), across = Math.atan2(d[0], -d[1]), ahead = Math.atan2(d[1], d[0]), what = luck(), fresh: Block[] = []
    const fence = (a: number, b: number) => { if (b - a > 0.6) fresh.push({ kind: 'fence', x: side((a + b) / 2)[0], z: side((a + b) / 2)[1], a: across, long: b - a }) }
    if (what < 0.34) {
      // just enough room for one
      const gap = between(3.2, 3.9), mid = between(left + gap / 2, right - gap / 2)
      if (right - left < gap + 1) continue
      fence(left - 0.8, mid - gap / 2); fence(mid + gap / 2, right + 0.8)
    } else if (what < 0.6) {
      // cars across the road, with a way round at one end
      const from = luck() < 0.5 ? left : right, way = from === left ? 1 : -1, gap = between(3.2, 4)
      for (let s = Math.abs(right - left) - 2.3; s > gap + 2.2; s -= 4.9) fresh.push({ kind: 'car', x: side(from + way * s)[0], z: side(from + way * s)[1], a: across + between(-0.12, 0.12), long: 0 })
    } else {
      // something parked at the edge and cones around it
      const way = luck() < 0.5 ? 1 : -1, edge = way > 0 ? right : left, c = side(edge - way * 1.4)
      fresh.push({ kind: 'car', x: c[0], z: c[1], a: ahead + between(-0.2, 0.2), long: 0 })
      for (const f of [-5, 5]) fresh.push({ kind: 'cone', x: c[0] + d[0] * f - d[1] * -way * 0.8, z: c[1] + d[1] * f + d[0] * -way * 0.8, a: 0, long: 0 })
    }
    if (fresh.some(b => inside(b.x, b.z))) continue
    const laid = lay([...blocks, ...fresh])
    if (passable([p[0] - d[0] * 14, p[1] - d[1] * 14], [p[0] + d[0] * 14, p[1] + d[1] * 14], laid)) blocks.push(...fresh)
  }
  const mixed = [...line.slots]
  for (let i = 3; i > 0; i--) { const j = Math.floor(luck() * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]] }
  const neat = (v: number) => Math.round(v * 1000) / 1000
  return { start: { at: line.at, face: line.face }, slots: mixed, stops, gone, blocks: blocks.map(b => ({ ...b, x: neat(b.x), z: neat(b.z), a: neat(b.a), long: neat(b.long) })) }
}
export const places = PLACES, lines = LINES
