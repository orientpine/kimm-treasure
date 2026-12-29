import { FEEL, spawn, step, TICK, type Input } from './kart'
import { digest } from './rules'
import { tracks, type Track } from './tracks'

/** Raise when kart.ts moves differently for the same input: older pages must not mix with a newer server. */
const PHYSICS = 1
/** Names the exact rules of driving. A tape only means something together with them. */
export const RULES = digest(PHYSICS + JSON.stringify(FEEL) + JSON.stringify(tracks.map(t => [t.laps, t.ramps, t.line])))

/** What was pressed, tick by tick, as run lengths: count, then steering and buttons in two signs. */
export const writeTape = (tape: Input[]) => {
  let out = '', last = '', n = 0
  for (const i of tape) { const k = (i.steer + 15).toString(36) + (Number(i.drift) | (Number(i.brake) << 1)); if (k === last) n++; else { if (n) out += n.toString(36) + '.' + last + ','; last = k; n = 1 } }
  return n ? out + n.toString(36) + '.' + last : out
}
/** Null when it is not a tape or longer than most ticks. */
export const readTape = (text: string, most: number): Input[] | null => {
  const out: Input[] = []
  for (const part of text.split(',')) {
    const m = /^([0-9a-z]{1,4})\.([0-9a-u])([0-3])$/.exec(part)
    if (!m) return null
    const n = parseInt(m[1], 36), steer = parseInt(m[2], 36) - 15, b = Number(m[3])
    if (!n || out.length + n > most) return null
    for (let i = 0; i < n; i++) out.push({ steer, drift: !!(b & 1), brake: !!(b & 2), use: false })
  }
  return out
}
export const msOf = (ticks: number) => Math.round(ticks * TICK * 1000)

/** Drives a tape again. Ticks to the finish, or null when it never gets there. */
export const rerun = (t: Track, tape: Input[]) => {
  const k = spawn(t, 0)
  for (let i = 0; i < tape.length; i++) { step(t, FEEL, k, tape[i]); if (k.lap >= t.laps) return i + 1 }
  return null
}
