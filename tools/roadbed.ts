import { campus, edgeDist, heightAt } from '../shared/campus'
import { posts } from '../shared/obstacles'
import { SHOULDER, tracks, type Track } from '../shared/tracks'

/** Steepest climb or drop of the built-up road bed; the land itself falls away much faster in places. */
const SLOPE = 0.15
const milli = (v: number) => Math.round(v * 1000) / 1000

/** For every slice of a course: how far from the centre the walls and posts let a kart go, and how high the bed lies. */
export const survey = (t: Track) => {
  const stops = posts()
  /** Distance from a point to the nearest wall or post, less half a kart. */
  const free = (x: number, z: number) => Math.min(...campus.buildings.map(b => edgeDist(x, z, b.poly) - 1), edgeDist(x, z, campus.bound) - 0.6, ...stops.map(p => Math.hypot(p[0] - x, p[1] - z) - 1.4))
  const edge = t.line.map((s, i) => milli(Math.min(t.wide[i] + SHOULDER, free(s.x, s.z))))
  // ways share roads and roads meet, so heights spread between all slices that are within a step of each other, along the road and across it
  const near = t.line.map((s, i) => t.line.flatMap((o, j) => { const d = Math.hypot(o.x - s.x, o.z - s.z); return d < 3 && j !== i ? [[j, d] as const] : [] }))
  let y = t.line.map((s, i) => Math.max(...[-1, -0.5, 0, 0.5, 1].map(o => heightAt(s.x - s.dz * o * (edge[i] + 1), s.z + s.dx * o * (edge[i] + 1)))) + 0.05)
  const land = y
  // never below the land: from every high spot it comes down no steeper than SLOPE, then the corners are rounded off
  for (let k = 0; k < 60; k++) y = y.map((h, i) => near[i].reduce((m, [j, d]) => Math.max(m, y[j] - d * SLOPE), h))
  for (let k = 0; k < 24; k++) y = y.map((h, i) => { let sum = h, n = 1; for (const [j] of near[i]) { sum += y[j]; n++ } return Math.max(land[i], sum / n) })
  return edge.map((e, i) => [e, milli(y[i])])
}

/** Run after moving a course, a building or the land: bun tools/roadbed.ts. Records driven on the old numbers no longer count then. */
if (import.meta.main) await Bun.write(new URL('../shared/roadbed.json', import.meta.url), JSON.stringify(Object.fromEntries(tracks.map(t => [t.id, survey(t)]))) + '\n')
