import { campus, type Pt } from '../shared/campus'

const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], long = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
/** Walls thinner than the slack the replay allows at a wall's face, each as the line along its middle. */
const lines = campus.buildings.flatMap(({ poly: p }): [Pt, Pt][] => {
  if (p.length !== 4 || Math.min(long(p[0], p[1]), long(p[1], p[2])) > 0.7) return []
  return long(p[0], p[1]) < long(p[1], p[2]) ? [[mid(p[0], p[1]), mid(p[2], p[3])]] : [[mid(p[1], p[2]), mid(p[3], p[0])]]
})
const side = (a: Pt, b: Pt, p: Pt) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))

/** Whether a step went through a thin wall. The page keeps players 0.45 m away from a wall's face, so an honest one never touches its middle. */
export const throughThinWall = (from: Pt, to: Pt) => lines.some(([a, b]) => side(a, b, from) !== side(a, b, to) && side(from, to, a) !== side(from, to, b))
