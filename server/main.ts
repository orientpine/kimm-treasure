import { mkdirSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { DEADLINE } from '../shared/rules'
import { Door, MAX_BYTES, type Asker } from './door'
import { Game } from './game'
import { Hunt } from './hunt'
import { loadSpots } from './spots'
import { Store } from './store'

const PORT = Number(process.env.PORT ?? 8830)
const BASE = '/kimm-treasure'
const DATA = process.env.DATA_DIR ?? join(import.meta.dir, '../data')
const DIST = resolve(import.meta.dir, '../dist')
const LOCAL = process.env.ALLOW_LOCAL === '1'
const ORIGINS = new Set(['https://orientpine.github.io', 'https://ori0a83.taila51692.ts.net'])
const MAX_SOCKETS = 300

mkdirSync(DATA, { recursive: true })
const game = new Game(new Store(join(DATA, 'game.sqlite')), new Hunt(loadSpots(join(DATA, 'spots.json'))), Number(process.env.DEADLINE_MS ?? DEADLINE))

const door = new Door(game)
let sockets = 0
/** The public page lives on GitHub Pages, so only a developer's own server hands out files, and only from dist. */
const page = async (path: string) => {
  const file = resolve(DIST, `.${path === '/' ? '/index.html' : path}`)
  return LOCAL && file.startsWith(DIST + sep) && (await Bun.file(file).exists()) ? new Response(Bun.file(file)) : new Response('not found', { status: 404 })
}

const listen = process.env.SOCKET ? { unix: process.env.SOCKET } : { hostname: '127.0.0.1', port: PORT }
const server = Bun.serve<Asker>({
  ...listen,
  async fetch(req, srv) {
    const { pathname } = new URL(req.url)
    if (pathname !== BASE && !pathname.startsWith(`${BASE}/`)) return new Response('not found', { status: 404 })
    const path = pathname.slice(BASE.length) || '/'
    if (path === '/ws') {
      const origin = req.headers.get('origin') ?? '', from = req.headers.get('x-forwarded-for') ?? 'local'
      if (!ORIGINS.has(origin) && !(LOCAL && /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin))) return new Response('origin', { status: 403 })
      if (sockets >= MAX_SOCKETS || !door.allow(from)) return new Response('busy', { status: 503 })
      return srv.upgrade(req, { data: { from, asked: 0 } }) ? undefined : new Response('upgrade', { status: 400 })
    }
    if (path === '/health') return Response.json({ ok: true, phase: game.standing().phase })
    return page(path)
  },
  websocket: {
    maxPayloadLength: MAX_BYTES,
    idleTimeout: 12,
    perMessageDeflate: true,
    open(ws) { sockets++; door.open(ws) },
    message(ws, raw) { door.message(ws, raw) },
    close(ws) { sockets--; door.close(ws) },
  },
})
console.log(`kimm-treasure on ${process.env.SOCKET ?? `127.0.0.1:${server.port}`}${BASE}/ until ${new Date(game.deadline).toISOString()}`)
