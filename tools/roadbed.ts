import { campus, edgeDist, heightAt } from '../shared/campus'
import { STEP } from '../shared/kart'
import { posts } from '../shared/obstacles'
import { SHOULDER, tracks, type Track } from '../shared/tracks'

/** Steepest climb or drop of the built-up road bed; the land itself falls away much faster in places. */
const SLOPE = 0.15
const milli = (v: number) => Math.round(v * 1000) / 1000

/** For every slice of a course: how far from the centre the walls and posts let a kart go, and how high the bed lies. */
export const survey = (t: Track) => {
  const n = t.line.length, stops = posts()
  /** Distance from a point to the nearest wall or post, less half a kart. */
  const free = (x: number, z: number) => Math.min(...campus.buildings.map(b => edgeDist(x, z, b.poly) - 1), edgeDist(x, z, campus.bound) - 0.6, ...stops.map(p => Math.hypot(p[0] - x, p[1] - z) - 1.4))
  const edge = t.line.map((s, i) => milli(Math.min(t.wide[i] + SHOULDER, free(s.x, s.z))))
  // the bed is never below the land: from every high spot it comes down no steeper than SLOPE, then the corners are rounded off
  const land = t.line.map((s, i) => Math.max(...[-1, -0.5, 0, 0.5, 1].map(o => heightAt(s.x - s.dz * o * (edge[i] + 1), s.z + s.dx * o * (edge[i] + 1)))) + 0.05)
  const top = land.map((_, i) => { let h = -99; for (let j = -40; j <= 40; j++) h = Math.max(h, land[(i + j + n) % n] - Math.abs(j) * STEP * SLOPE); return h })
  return edge.map((e, i) => { let sum = 0; for (let j = -5; j <= 5; j++) sum += top[(i + j + n) % n]; return [e, milli(Math.max(sum / 11, land[i]))] })
}

/** Run after moving a course, a building or the land: bun tools/roadbed.ts. Records driven on the old numbers no longer count then. */
if (import.meta.main) await Bun.write(new URL('../shared/roadbed.json', import.meta.url), JSON.stringify(Object.fromEntries(tracks.map(t => [t.id, survey(t)]))) + '\n')
