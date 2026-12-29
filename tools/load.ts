/**
 * Bots that really run the campus over WebSocket and report what players would feel.
 * bun tools/load.ts <ws url> <bots> <seconds> [edge ip] [url to watch ...]
 */
import { campus, doorOf, type Pt } from '../shared/campus'
import { SPEED, type FromClient, type FromServer } from '../shared/rules'
import { route } from './route'

const [target, bots = '100', seconds = '60', edge = '', ...watch] = process.argv.slice(2)
const url = new URL(target), host = url.hostname
if (edge && edge !== '-') url.hostname = edge
const tag = `부하${Math.random().toString(36).slice(2, 6).replace(/[^a-z0-9]/g, 'x')}`
const until = Date.now() + Number(seconds) * 1000
const stat = { joined: 0, closed: 0, errors: 0, sent: 0, got: 0, bytes: 0, snaps: 0, begun: 0, finished: 0, treasures: 0, nope: [] as string[], rtt: [] as number[], join: [] as number[] }
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const pct = (a: number[], p: number) => { const s = a.toSorted((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : NaN }
const legs = new Map<string, Pt[]>()
const leg = (a: string, b: string) => { const k = `${a}>${b}`; let r = legs.get(k); if (!r) legs.set(k, (r = route(doorOf(a), doorOf(b)))); return r }
const codes = campus.buildings.filter(b => b.door).map(b => b.code)
for (const c of campus.courses) c.stops.slice(1).forEach((s, i) => leg(c.stops[i], s))
const tours = Array.from({ length: 12 }, (_, i) => { let at = 'GATE'; return Array.from({ length: 5 }, (_, k) => { const to = codes[(i * 7 + k * 11) % codes.length], r = leg(at, to); at = to; return r }).flat() })

const bot = (i: number) => {
  const born = performance.now()
  const ws = new WebSocket(url, { headers: { Host: host, Origin: 'https://orientpine.github.io' }, tls: { serverName: host } } as never)
  let x = 0, z = 0, path: Pt[] = [], goAt = Infinity, last = 0, up = false
  const send = (m: FromClient) => { ws.send(JSON.stringify(m)); stat.sent++ }
  const start = () => send({ t: 'start', mode: i % 2 ? campus.courses[(i >> 1) % 3].id : 'hunt' })
  ws.onopen = () => send({ t: 'hello', nick: `${tag}${String(i).padStart(3, '0')}` })
  ws.onerror = () => { stat.errors++ }
  ws.onclose = () => { if (Date.now() < until) stat.closed++; up = false }
  ws.onmessage = e => {
    const raw = String(e.data), m = JSON.parse(raw) as FromServer
    stat.got++; stat.bytes += raw.length
    if (m.t === 'welcome') { up = true; stat.joined++; stat.join.push(performance.now() - born); start() }
    else if (m.t === 'begin') {
      stat.begun++; x = m.x; z = m.z; goAt = performance.now() + m.wait; last = goAt
      path = m.mode === 'hunt' ? [...tours[i % 12]] : m.stops.slice(1).flatMap((s, k) => leg(m.stops[k], s))
    } else if (m.t === 'pong') stat.rtt.push(performance.now() - m.c)
    else if (m.t === 'snap') { stat.snaps++; x = m.x; z = m.z }
    else if (m.t === 'got') stat.treasures++
    else if (m.t === 'nope') stat.nope.push(m.why)
    else if (m.t === 'end') { stat.finished++; goAt = Infinity; setTimeout(() => up && start(), 1000) }
  }
  const step = setInterval(() => {
    const now = performance.now()
    if (!up || now < goAt) return
    let d = (Math.min(300, now - last) / 1000) * SPEED * 0.98
    last = now
    while (d > 0 && path.length) {
      const [tx, tz] = path[0], L = Math.hypot(tx - x, tz - z)
      if (L <= d) { x = tx; z = tz; d -= L; path.shift() } else { x += ((tx - x) / L) * d; z += ((tz - z) / L) * d; d = 0 }
    }
    send({ t: 'p', x, z, r: 0 })
  }, 100)
  const ping = setInterval(() => { if (up) send({ t: 'ping', c: performance.now() }) }, 2000)
  return () => { clearInterval(step); clearInterval(ping); ws.close() }
}

const probe = async (ms: number) => {
  const out: Record<string, number[]> = Object.fromEntries(watch.map(w => [w, []])), end = Date.now() + ms
  while (Date.now() < end) {
    await Promise.all(watch.map(async w => { const t = performance.now(), r = await fetch(w, { signal: AbortSignal.timeout(10_000) }).catch(() => null); await r?.arrayBuffer(); out[w].push(r?.ok ? performance.now() - t : 10_000) }))
    await sleep(250)
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { n: v.length, p50: pct(v, 0.5), p95: pct(v, 0.95), fail: v.filter(t => t >= 10_000).length }]))
}

const before = watch.length ? await probe(8000) : {}
const stops: (() => void)[] = []
for (let i = 0; i < Number(bots); i++) { stops.push(bot(i)); await sleep(40) }
await sleep(2000)
const t0 = Date.now(), bytes0 = stat.bytes, sent0 = stat.sent
const [during] = await Promise.all([watch.length ? probe(Math.max(1000, until - Date.now() - 1000)) : {}, sleep(Math.max(0, until - Date.now() - 500))])
const live = stat.joined - stat.closed, span = (Date.now() - t0) / 1000
stops.forEach(s => s())
console.log(JSON.stringify({ bots: Number(bots), live, joined: stat.joined, dropped: stat.closed, errors: stat.errors, refused: stat.nope, begun: stat.begun, finished: stat.finished, treasures: stat.treasures, pushedBack: stat.snaps, rttMs: { p50: pct(stat.rtt, 0.5), p95: pct(stat.rtt, 0.95), max: pct(stat.rtt, 1), n: stat.rtt.length }, joinMs: { p50: pct(stat.join, 0.5), p95: pct(stat.join, 0.95) }, upPerSec: Math.round((stat.sent - sent0) / span), downKBps: Math.round((stat.bytes - bytes0) / span / 1024), before, during }, null, 1))
process.exit(live === Number(bots) && !stat.errors ? 0 : 1)
