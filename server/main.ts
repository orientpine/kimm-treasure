import { mkdirSync } from 'node:fs'
import { join, normalize } from 'node:path'
import { DEADLINE, type FromClient } from '../shared/rules'
import { Game, type Player } from './game'
import { loadSpots } from './spots'
import { Store } from './store'

const PORT = Number(process.env.PORT ?? 8830)
const BASE = '/kimm-treasure'
const DATA = process.env.DATA_DIR ?? join(import.meta.dir, '../data')
const DIST = process.env.DIST_DIR ?? join(import.meta.dir, '../dist')
const LOCAL = process.env.ALLOW_LOCAL === '1'
const ORIGINS = new Set(['https://orientpine.github.io', 'https://ori0a83.taila51692.ts.net'])
const MAX_SOCKETS = 400
const MAX_PER_SECOND = 40

mkdirSync(DATA, { recursive: true })
const store = new Store(join(DATA, 'game.sqlite'))
const game = new Game(store, loadSpots(join(DATA, 'spots.json')), Number(process.env.DEADLINE_MS ?? DEADLINE))

type Sock = { player: Player | null; count: number; since: number }
let sockets = 0

const listen = process.env.SOCKET ? { unix: process.env.SOCKET } : { hostname: '127.0.0.1', port: PORT }
Bun.serve<Sock>({
  ...listen,
  async fetch(req, srv) {
    const path = new URL(req.url).pathname.replace(BASE, '') || '/'
    const cors = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
    if (path === '/ws') {
      const origin = req.headers.get('origin') ?? ''
      if (!ORIGINS.has(origin) && !(LOCAL && /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin))) return new Response('origin', { status: 403 })
      if (sockets >= MAX_SOCKETS) return new Response('full', { status: 503 })
      return srv.upgrade(req, { data: { player: null, count: 0, since: 0 } }) ? undefined : new Response('upgrade', { status: 400 })
    }
    if (path === '/health') return Response.json({ ok: true, online: game.players.size, closed: game.closed }, { headers: cors })
    if (path === '/boards') return Response.json({ boards: game.boards, closed: game.closed, deadline: game.deadline, now: Date.now() }, { headers: cors })
    const file = Bun.file(join(DIST, normalize(path === '/' ? '/index.html' : decodeURIComponent(path))))
    return (await file.exists()) ? new Response(file) : new Response('not found', { status: 404 })
  },
  websocket: {
    maxPayloadLength: 512,
    idleTimeout: 60,
    perMessageDeflate: false,
    open() { sockets++ },
    message(ws, raw) {
      const now = Date.now(), d = ws.data
      if (now - d.since > 1000) { d.since = now; d.count = 0 }
      if (++d.count > MAX_PER_SECOND) return void (d.count > MAX_PER_SECOND * 3 && ws.close(1008, 'rate'))
      let msg: FromClient
      try { msg = JSON.parse(String(raw)) } catch { return ws.close(1007, 'json') }
      if (!msg || typeof msg !== 'object') return ws.close(1007, 'shape')
      if (d.player) return game.handle(d.player, msg)
      if (msg.t === 'hello') d.player = game.join(msg, m => { ws.send(JSON.stringify(m)) })
    },
    close(ws) { sockets--; if (ws.data.player) game.leave(ws.data.player) },
  },
})
setInterval(() => game.tick(), 200)
setInterval(() => game.announce(), 2000)
console.log(`kimm-treasure on ${process.env.SOCKET ?? `127.0.0.1:${PORT}`}${BASE}/ until ${new Date(game.deadline).toISOString()}`)
