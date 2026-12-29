import { mkdirSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { DEADLINE, type Ask } from '../shared/rules'
import { Game } from './game'
import { loadSpots } from './spots'
import { Store } from './store'

const PORT = Number(process.env.PORT ?? 8830)
const BASE = '/kimm-treasure'
const DATA = process.env.DATA_DIR ?? join(import.meta.dir, '../data')
const DIST = resolve(import.meta.dir, '../dist')
const LOCAL = process.env.ALLOW_LOCAL === '1'
const ORIGINS = new Set(['https://orientpine.github.io', 'https://ori0a83.taila51692.ts.net'])
const MAX_SOCKETS = 300
/** A phone that vanished mid-goodbye must not keep one of the tunnel's few places. */
const LINGER_MS = 1000
/** A connection that asks nothing for this long gives its place to someone who will. A weak phone may need nine seconds to upload a run. */
const QUIET_MS = Number(process.env.QUIET_MS ?? 11_000)
const MAX_BYTES = 192 * 1024
/** Requests one address may make: a whole lecture hall can sit behind one, so the burst is generous. */
const BURST = 400
const PER_SECOND = 40

mkdirSync(DATA, { recursive: true })
const game = new Game(new Store(join(DATA, 'game.sqlite')), loadSpots(join(DATA, 'spots.json')), Number(process.env.DEADLINE_MS ?? DEADLINE))

type Sock = { from: string; asked: number; quiet?: Timer }
let sockets = 0
const buckets = new Map<string, { left: number; at: number }>()
const allow = (who: string, burst = BURST, perSecond = PER_SECOND) => {
  const now = Date.now(), b = buckets.get(who) ?? { left: burst, at: now }
  b.left = Math.min(burst, b.left + ((now - b.at) / 1000) * perSecond)
  b.at = now
  buckets.set(who, b)
  if (b.left < 1) return false
  b.left--
  return true
}
/** Joining makes a lasting nickname, so it has a tighter limit that still lets a whole hall in at once. */
const mayJoin = (from: string) => allow(`join ${from}`, 300, 1)
/** The public page lives on GitHub Pages, so only a developer's own server hands out files, and only from dist. */
const page = async (path: string) => {
  const file = resolve(DIST, `.${path === '/' ? '/index.html' : path}`)
  return LOCAL && file.startsWith(DIST + sep) && (await Bun.file(file).exists()) ? new Response(Bun.file(file)) : new Response('not found', { status: 404 })
}
setInterval(() => { for (const [k, b] of buckets) if (Date.now() - b.at > 400_000) buckets.delete(k) }, 60_000)

const listen = process.env.SOCKET ? { unix: process.env.SOCKET } : { hostname: '127.0.0.1', port: PORT }
const server = Bun.serve<Sock>({
  ...listen,
  async fetch(req, srv) {
    const { pathname } = new URL(req.url)
    if (pathname !== BASE && !pathname.startsWith(`${BASE}/`)) return new Response('not found', { status: 404 })
    const path = pathname.slice(BASE.length) || '/'
    if (path === '/ws') {
      const origin = req.headers.get('origin') ?? '', from = req.headers.get('x-forwarded-for') ?? 'local'
      if (!ORIGINS.has(origin) && !(LOCAL && /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin))) return new Response('origin', { status: 403 })
      if (sockets >= MAX_SOCKETS || !allow(from)) return new Response('busy', { status: 503 })
      return srv.upgrade(req, { data: { from, asked: 0 } }) ? undefined : new Response('upgrade', { status: 400 })
    }
    if (path === '/health') return Response.json({ ok: true, phase: game.standing().phase })
    return page(path)
  },
  websocket: {
    maxPayloadLength: MAX_BYTES,
    idleTimeout: 12,
    perMessageDeflate: true,
    open(ws) { sockets++; ws.data.quiet = setTimeout(() => ws.terminate(), QUIET_MS) },
    message(ws, raw) {
      clearTimeout(ws.data.quiet)
      if (++ws.data.asked > 1) return ws.close(1008, 'one question')
      let ask: Ask
      try { ask = JSON.parse(String(raw)) } catch { return ws.close(1007, 'json') }
      ws.send(JSON.stringify(ask?.t === 'join' && !mayJoin(ws.data.from) ? { t: 'nope', why: '들어오는 사람이 너무 많아요. 1분 뒤 다시 눌러 주세요.' } : game.answer(ask)), true)
      ws.close(1000)
      setTimeout(() => ws.terminate(), LINGER_MS)
    },
    close(ws) { sockets--; clearTimeout(ws.data.quiet) },
  },
})
console.log(`kimm-treasure on ${process.env.SOCKET ?? `127.0.0.1:${server.port}`}${BASE}/ until ${new Date(game.deadline).toISOString()}`)
