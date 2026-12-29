import { campus, doorOf, type Pt } from '../shared/campus'
import { SPEED } from '../shared/rules'
import { record, Run, Trace } from '../shared/run'
import { route } from './route'

/** Prints one honest full-speed trace per course for load.py to upload. */
console.log(JSON.stringify(campus.courses.slice(0, 2).map(c => {
  const from = doorOf(c.stops[0]), trace = new Trace(from), run = new Run(c.id)
  let [x, z]: Pt = from, t = 0
  outer: for (const [tx, tz] of c.stops.slice(1).flatMap((s, i) => route(doorOf(c.stops[i]), doorOf(s)))) while (Math.hypot(tx - x, tz - z) > 0.02) {
    const d = Math.hypot(tx - x, tz - z), k = Math.min(1, (SPEED * 0.1) / d)
    x += (tx - x) * k; z += (tz - z) * k; t += 100 * Math.min(1, d / (SPEED * 0.1))
    record(run, trace, t, x, z)
    if (run.done) break outer
  }
  if (!run.done) throw new Error(`bot cannot run ${c.id}`)
  return { mode: c.id, trace: trace.text, ms: run.ms }
})))
