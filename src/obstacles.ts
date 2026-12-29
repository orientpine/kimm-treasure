import { campus, yardAt, type Pt } from '../shared/campus'

/** Things that stop feet but are not buildings. Kept apart from the drawing code so tests can walk around them without a canvas. */

const [gx, gz] = campus.gate
/** Gate frame: metres into the campus from the start line, metres right of the road centre. */
export const GATE_U: Pt = [0.944, -0.331]
export const gateAt = (along: number, right: number): Pt => [gx - 0.6 + GATE_U[0] * along - GATE_U[1] * right, gz - 1.4 + GATE_U[1] * along + GATE_U[0] * right]

/** Corner posts of the test bed shed, in the yard's own frame. */
const YARD_POSTS: Pt[] = [[43.1, -8.4], [43.1, -4.1], [42.8, -12.4]]

export const BRIDGE = [-1, 1].map((s): Pt => [-148 + s * 0.796 * 6.6, 53.2 - s * 0.605 * 6.6])
/** Solar roofs over the car park: both ends, width. */
export const SOLAR = [[-117.5, 65.5, -78.5, 34.5, 7], [-101, 74.5, -56, 40, 12]]
export const columns = ([ax, az, bx, bz]: number[]): Pt[] => {
  const L = Math.hypot(bx - ax, bz - az), out: Pt[] = []
  for (let s = 2.5; s < L; s += 7.4) out.push([ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L])
  return out
}
export const SEAT_YAW = 0.46
export const SEATS = [0, 1, 2, 3].map((k): Pt => [-76 + k * 2.6, 116.5 + k * 4.6])

/** Round posts, close enough together that nobody slips between two of the same wall. */
export const posts = (): Pt[] => {
  const out: Pt[] = [], ring = (a0: number, a1: number, r0: number, r1: number) => {
    const n = Math.max(1, Math.ceil((a1 - a0) / 1.1)), k = Math.max(1, Math.ceil((r1 - r0) / 1.1))
    for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) if (!i || !j || i === n || j === k) out.push(gateAt(a0 + ((a1 - a0) * i) / n, r0 + ((r1 - r0) * j) / k))
  }
  for (const s of [-1, 1]) {
    for (const r of [s * 9, s * 12.1]) ring(-1.6, 1.6, r - 0.1, r + 0.1)
    ring(-0.2, 0.2, Math.min(s * 12.6, s * 22.2), Math.max(s * 12.6, s * 22.2))
  }
  for (const a of [7.4, 22]) ring(a - 0.5, a + 0.5, 8.9, 9.1)
  ring(43, 48.6, 8.9, 9.1)
  for (const [x, z] of BRIDGE) for (let k = -5; k <= 5; k++) out.push([x + 0.605 * k, z + 0.796 * k])
  for (const [x, z] of SEATS) for (const d of [-1.7, 0, 1.7]) out.push([x + d * Math.cos(SEAT_YAW), z - d * Math.sin(SEAT_YAW)])
  return [...out, ...SOLAR.flatMap(columns), ...YARD_POSTS.map(p => yardAt(...p))]
}
