/**
 * Bots that play like people do: join, read the board, start, run for the real time, upload the trace, again.
 * bun tools/load.ts <ws url> <players> <seconds> <arrive within seconds> [edge ips, comma separated, or -] [url to watch ...]
 */
import { campus, doorOf, type Pt } from '../shared/campus'
import { SPEED, type Answer, type Ask } from '../shared/rules'
import { readTrace, Run, Trace } from '../shared/run'
import { route } from './route'

const [target, players = '100', seconds = '60', arrive = '0', edges = '-', ...watch] = process.argv.slice(2)
const until = performance.now() + Number(seconds) * 1000, ips = edges === '-' ? [] : edges.split(','), host = new URL(target).hostname
const tag = Math.random().toString(36).slice(2, 5)
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const pct = (a: number[], p: number) => { const s = a.toSorted((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : null }
const spans: Record<string, number[]> = { join: [], start: [], finish: [], boards: [] }
const count = { sockets: 0, refused: 0, gaveUp: 0, answers: 0, saved: 0, open: 0, peak: 0 }
const nopes = new Map<string, number>()

const once = (ask: Ask) => new Promise<Answer>((resolve, reject) => {
  const url = new URL(target)
  if (ips.length) url.hostname = ips[Math.floor(Math.random() * ips.length)]
  const ws = new WebSocket(url, { headers: { Host: host, Origin: 'https://orientpine.github.io' }, tls: { serverName: host } } as never)
  count.sockets++
  count.peak = Math.max(count.peak, ++count.open)
  let timer = setTimeout(() => { ws.close(); reject(new Error('busy')) }, 6000)
  ws.onopen = () => { clearTimeout(timer); timer = setTimeout(() => { ws.close(); reject(new Error('timeout')) }, 9000); ws.send(JSON.stringify(ask)) }
  ws.onmessage = e => { resolve(JSON.parse(String(e.data))) }
  ws.onerror = () => {}
  ws.onclose = () => { clearTimeout(timer); count.open--; reject(new Error('closed')) }
})
const ask = async (m: Ask, patience = 45_000): Promise<Answer | null> => {
  const t0 = performance.now()
  for (let i = 0; !i || performance.now() - t0 < patience; i++) {
    const a = await once(m).catch(() => null)
    if (a && !(a.t === 'nope' && a.retry)) {
      count.answers++
      spans[m.t]?.push(performance.now() - t0)
      if (a.t === 'nope') nopes.set(a.why, (nopes.get(a.why) ?? 0) + 1)
      return a
    }
    count.refused++
    await sleep(Math.min(4000, 400 * 1.5 ** i) * (0.3 + 1.4 * Math.random()))
  }
  if (m.t !== 'boards') count.gaveUp++
  return null
}

const runs = campus.courses.slice(0, 2).map(c => {
  const from = doorOf(c.stops[0]), trace = new Trace(from), run = new Run(c.id)
  let [x, z]: Pt = from, t = 0
  outer: for (const [tx, tz] of c.stops.slice(1).flatMap((s, i) => route(doorOf(c.stops[i]), doorOf(s)))) while (Math.hypot(tx - x, tz - z) > 0.02) {
    const d = Math.hypot(tx - x, tz - z), k = Math.min(1, (SPEED * 0.1) / d)
    x += (tx - x) * k; z += (tz - z) * k; t += 100 * Math.min(1, d / (SPEED * 0.1))
    run.step(...trace.add(t, x, z))
    if (run.done) break outer
  }
  if (!run.done || !readTrace(trace.text, from).length) throw new Error(`bot cannot run ${c.id}`)
  return { mode: c.id, trace: trace.text, ms: run.ms }
})

const play = async (i: number) => {
  await sleep(Math.random() * Number(arrive) * 1000)
  const me = await ask({ t: 'join', nick: `부하${tag}${i}` })
  if (me?.t !== 'welcome') return
  for (let n = 0; performance.now() < until; n++) {
    await ask({ t: 'boards' }, 5000)
    const r = runs[(i + n) % 2], ticket = await ask({ t: 'start', token: me.token, mode: r.mode })
    if (ticket?.t !== 'ticket') return
    await sleep(ticket.wait + r.ms + 50)
    const done = await ask({ t: 'finish', token: me.token, run: ticket.run, trace: r.trace })
    if (done?.t === 'result' && done.saved) count.saved++
    await sleep(1500 + Math.random() * 3000)
  }
}
let over = false
const probe = async () => {
  const out: Record<string, number[]> = Object.fromEntries(watch.map(w => [w, []]))
  while (!over) {
    await Promise.all(watch.map(async w => { const t = performance.now(), r = await fetch(w, { signal: AbortSignal.timeout(10_000) }).catch(() => null); await r?.arrayBuffer(); out[w].push(r?.ok ? performance.now() - t : 10_000) }))
    await sleep(250)
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { n: v.length, p50: pct(v, 0.5), p95: pct(v, 0.95), fail: v.filter(t => t >= 10_000).length }]))
}

const watching = probe(), t0 = performance.now()
await Promise.all(Array.from({ length: Number(players) }, (_, i) => play(i)))
over = true
const report = { players: Number(players), arriveWithin: Number(arrive), took: Math.round((performance.now() - t0) / 1000), ...count, nopes: Object.fromEntries(nopes), ms: Object.fromEntries(Object.entries(spans).map(([k, v]) => [k, { n: v.length, p50: pct(v, 0.5), p95: pct(v, 0.95), max: pct(v, 1) }])), watch: await watching }
console.log(`LOAD ${JSON.stringify(report)}`)
process.exit(count.gaveUp || nopes.size || spans.join.length < Number(players) ? 1 : 0)
