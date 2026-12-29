import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { campus, edgeDist, inPoly, yardAt, type Pt } from '../shared/campus'
import { blocked, MAP } from '../shared/rules'

const tenth = ([x, z]: Pt): Pt => [Math.round(x * 10) / 10 || 0, Math.round(z * 10) / 10 || 0]
const byMound = (rand: () => number): Pt => {
  const [s, t] = campus.yard.mound
  for (;;) {
    const p = tenth(yardAt(s + (rand() - 0.5) * 4, t + (rand() - 0.5) * 6))
    if (!blocked(...p, 1.4)) return p
  }
}

/** Treasure spots are rolled once on the server and never enter the public repository. The first one lies by the test bed's earth mound. */
export const rollSpots = (rand: () => number = Math.random): Pt[] => {
  const xs = campus.bound.map(p => p[0]), zs = campus.bound.map(p => p[1])
  const lo: Pt = [Math.min(...xs), Math.min(...zs)], hi: Pt = [Math.max(...xs), Math.max(...zs)]
  const spots = [byMound(rand)]
  for (let tries = 0; tries < 60_000 && spots.length < 170; tries++) {
    const x = lo[0] + rand() * (hi[0] - lo[0]), z = lo[1] + rand() * (hi[1] - lo[1])
    if (blocked(x, z, 1.4) || edgeDist(x, z, campus.bound) < 6) continue
    const wall = Math.min(...campus.buildings.map(b => edgeDist(x, z, b.poly)))
    const tree = campus.trees.some(t => Math.hypot(t[0] - x, t[1] - z) < 1.6)
    if (tree || campus.cars.some(c => Math.hypot(c[0] - x, c[1] - z) < 3)) continue
    if (wall > 7 && rand() > 0.25) continue
    if (Math.hypot(x - campus.gate[0], z - campus.gate[1]) < 25 || !inPoly(x, z, campus.bound)) continue
    if (spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 17)) continue
    spots.push(tenth([x, z]))
  }
  return spots
}

/** The kept spots, or null when there are none for this campus. */
export const readSpots = (path: string): Pt[] | null => {
  const kept = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
  return kept?.map === MAP ? kept.spots : null
}

/** Spots belong to one campus: after the map changes they are rolled again, since old ones may lie inside a new wall. */
export const loadSpots = (path: string): Pt[] => {
  const kept = readSpots(path)
  if (kept) return kept
  const spots = rollSpots()
  writeFileSync(path, JSON.stringify({ map: MAP, spots }), { mode: 0o600 })
  return spots
}
