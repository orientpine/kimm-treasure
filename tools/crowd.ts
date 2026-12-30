import { STOPS } from '../shared/course'
import { IDLE, spawn, speedOf, step, type Input } from '../shared/kart'
import { pilot } from '../shared/pilot'
import type { Answer, Ask } from '../shared/rules'
import { feelOf, MACHINES } from '../shared/machines'
import { writeRun } from '../shared/tape'
import { Ways } from '../shared/way'

/** Plays many people at once, from joining to a record on the board: bun tools/crowd.ts <ws url> <people> <origin> [name]. Everybody drives for as long as the run really takes, reads the board meanwhile, and asks for a ghost. Prints what they felt as one line of JSON. */
const [url, count, origin, name = '떼'] = process.argv.slice(2), known = new Map<number, Ways>()
const waysOf = (kind: number) => { const f = feelOf(kind), w = known.get(kind) ?? new Ways(2, 1 / f.grass, f.ram); known.set(kind, w); return w }
/** A run of its own for each, because copies are refused. */
const lap = (seed: number) => {
  const kind = seed % MACHINES.length, f = feelOf(kind), ways = waysOf(kind)
  for (let shake = 3; ; shake *= 0.7) {
    const k = spawn(), tape: Input[] = []
    let r = seed * 7919 + 1, sway = 0, slow = 0
    while (k.lap < STOPS.length && tape.length < 60 * 170) { const i = pilot(ways, f, k); r = (r * 16807) % 2147483647; sway = sway * 0.9 + (r / 2147483647 - 0.5) * shake; slow = speedOf(k) < 1.5 ? slow + 1 : 0; const c = { ...IDLE, ...i, steer: Math.max(-15, Math.min(15, Math.round(i.steer + sway))), back: slow === 90 }; tape.push(c); step(f, k, c) }
    if (k.lap >= STOPS.length) return { text: writeRun({ kind, tape }), ms: (tape.length * 1000) / 60 }
  }
}
const waits: Record<string, number[]> = {}
let refused = 0
/** One question on a line of its own, asked again like the page does when the line is refused. */
const ask = async (m: Ask): Promise<Answer> => {
  const from = performance.now()
  for (let n = 0; ; n++) {
    const a = await new Promise<Answer | null>(done => { const ws = new WebSocket(url, { headers: { origin } } as never), t = setTimeout(() => { ws.close(); done(null) }, 9000); ws.onopen = () => ws.send(JSON.stringify(m)); ws.onmessage = e => { clearTimeout(t); done(JSON.parse(String(e.data))); ws.close() }; ws.onclose = () => { clearTimeout(t); done(null) } })
    if (a) { (waits[m.t] ??= []).push(performance.now() - from); return a }
    refused++
    if (n > 25) throw new Error(`no answer to ${m.t}`)
    await Bun.sleep(Math.min(4000, 400 * 1.5 ** n) * (0.3 + 1.4 * Math.random()))
  }
}
const people = Array.from({ length: Number(count) }, (_, i) => ({ nick: `${name}${i}`, ...lap(i + 1 + Number(BigInt(Bun.hash(name)) % 90_000n)) }))
const ends = await Promise.all(people.map(async p => {
  try {
    await Bun.sleep(Math.random() * 3000)
    const w = await ask({ t: 'join', nick: p.nick })
    if (w.t !== 'welcome') return `join: ${w.t === 'nope' ? w.why : w.t}`
    await ask({ t: 'ghost', mode: 'campus', who: 'top', token: w.token })
    const run = w.next[0].run, start = performance.now()
    await ask({ t: 'go', run, ago: 0 })
    while (performance.now() - start < p.ms + 300) { await Bun.sleep(Math.min(15_000, p.ms + 350 - (performance.now() - start))); if (performance.now() - start < p.ms) await ask({ t: 'boards' }) }
    const r = await ask({ t: 'finish', token: w.token, run, trace: p.text })
    return r.t === 'result' && r.saved ? 'saved' : `finish: ${r.t === 'nope' ? r.why : r.t}`
  } catch (e) { return String(e) }
}))
const said: Record<string, number> = {}
for (const e of ends) said[e] = (said[e] ?? 0) + 1
console.log(JSON.stringify({ people: ends.length, said, refused, wait_ms: Object.fromEntries(Object.entries(waits).map(([k, v]) => { v.sort((a, b) => a - b); return [k, { n: v.length, p50: Math.round(v[v.length >> 1]), p95: Math.round(v[Math.floor(v.length * 0.95)]), max: Math.round(v[v.length - 1]) }] })) }))
export {}
