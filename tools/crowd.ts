import { FEEL, spawn, step, TICK, type Input } from '../shared/kart'
import { pilot } from '../shared/pilot'
import { tracks, track } from '../shared/tracks'
import { pack, type Hear } from '../shared/wire'

/** Plays many people at once: bun tools/crowd.ts <ws url> <people> <origin> [seconds]. Prints what they felt as one line of JSON. */
const [url, people, origin, limit = '60'] = process.argv.slice(2), N = Number(people), MS = TICK * 1000
const q = (a: number[], f: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * f))] * 10) / 10 : null }
const gaps: number[] = [], lags: number[] = [], waits: number[] = [], refused: Record<string, number> = {}
let raced = 0, finished = 0, dropped = 0, together = 0, bytes = 0

const one = (i: number) => new Promise<void>(end => {
  const born = performance.now(), ws = new WebSocket(url, { headers: { origin } } as never), t = tracks[i % 3 ? 0 : 1]
  ws.binaryType = 'arraybuffer'
  let skew = 0, lag = Infinity, last = 0, loop: Timer | null = null, racing = false
  const pings = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'ping', at: performance.now() })), 1000), stop = setTimeout(() => ws.close(), Number(limit) * 1000)
  ws.onopen = () => { ws.send(JSON.stringify({ t: 'join', course: t.id, nick: `달림${i}`, kind: i % 4 })); ws.send(JSON.stringify({ t: 'ping', at: performance.now() })) }
  ws.onmessage = e => {
    if (typeof e.data !== 'string') { const now = performance.now(); bytes += e.data.byteLength; if (last) gaps.push(now - last); last = now; return }
    const m: Hear = JSON.parse(e.data)
    if (m.t === 'pong') { const r = performance.now() - m.at; lags.push(r); if (r < lag) { lag = r; skew = m.now + r / 2 - performance.now() } }
    if (m.t === 'start') {
      racing = true; raced++; together += m.list.filter(p => p.human).length; waits.push(performance.now() - born)
      const k = spawn(track(t.id), m.list.find(p => p.id === m.you)!.slot); let tick = 0, input: Input, over = false
      loop = setInterval(() => {
        const due = Math.floor((performance.now() + skew - m.go) / MS)
        while (tick < due) { input = pilot(t, FEEL, k, { line: (i % 5) - 2, skill: 1 }); step(t, FEEL, k, input); tick++; if (tick % 3 === 0 && ws.readyState === 1) ws.send(pack(m.you, tick, k, input)); if (!over && k.lap >= t.laps) { over = true; finished++; ws.send(JSON.stringify({ t: 'did', list: [{ t: 'done', who: m.you, tick }] })) } }
      }, 16)
    }
  }
  ws.onclose = e => { clearInterval(pings); clearTimeout(stop); if (loop) clearInterval(loop); if (!racing) refused[e.reason || String(e.code)] = (refused[e.reason || String(e.code)] ?? 0) + 1; else if (e.code !== 1000 && e.code !== 1005) dropped++; end() }
})
const t0 = performance.now()
await Promise.all(Array.from({ length: N }, async (_, i) => { await Bun.sleep(Math.random() * 3000); await one(i) }))
const secs = (performance.now() - t0) / 1000
console.log('CROWD', JSON.stringify({ people: N, raced, finished, dropped, refused, together: raced ? Math.round((together / raced) * 10) / 10 : 0, wait_s: [q(waits, 0.5)! / 1000, q(waits, 1)! / 1000], snapshot_gap_ms: { p50: q(gaps, 0.5), p95: q(gaps, 0.95), p99: q(gaps, 0.99), max: q(gaps, 1) }, round_trip_ms: { p50: q(lags, 0.5), p95: q(lags, 0.95), max: q(lags, 1) }, kb_per_s_each: Math.round((bytes / 1024 / secs / N) * 10) / 10 }))
