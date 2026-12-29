import { gzipSync } from 'node:zlib'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { Rooms, type Seat } from './rooms'

/** The machine race on its own: another process, another folder, nothing shared with the treasure game or its records. */
const BASE = '/kimm-kart-test'
const DIST = process.env.DIST_DIR ?? join(import.meta.dir, '../dist-kart')
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', webp: 'image/webp', hdr: 'application/octet-stream', glb: 'model/gltf-binary' }

type Page = { body: Uint8Array<ArrayBuffer>; packed: Uint8Array<ArrayBuffer> | null; type: string; keep: boolean }
/** Every file is read once at the start; an address that is not in this table does not exist. */
const pages = new Map<string, Page>()
const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else { const body = new Uint8Array(readFileSync(p)), ext = f.split('.').pop()!; pages.set('/' + relative(DIST, p), { body, packed: ext === 'webp' ? null : new Uint8Array(gzipSync(body)), type: TYPES[ext] ?? 'application/octet-stream', keep: /-[a-z0-9]{8}\.(js|css)$/.test(f) || ext !== 'html' }) } } }
walk(DIST)
pages.set('/', pages.get('/kart.html')!)

/** The public tunnel lets about twenty connections in per address. Races may hold this many; the rest stays free for the page and for records. */
const PER_ADDRESS = 12
const ORIGINS = /^https:\/\/ori0a83\.taila51692\.ts\.net$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/
const rooms = new Rooms(), held = new Map<string, number>()
setInterval(() => rooms.step(), 15)

type Sock = { from: string; seat: Seat | null; silent?: Timer }
const server = Bun.serve<Sock>({
  ...(process.env.SOCKET ? { unix: process.env.SOCKET } : { hostname: '127.0.0.1', port: Number(process.env.PORT ?? 8841) }),
  fetch(req, srv) {
    const { pathname } = new URL(req.url), none = { 'X-Robots-Tag': 'noindex, nofollow' }
    if (pathname === BASE) return new Response(null, { status: 302, headers: { ...none, Location: `${BASE}/` } })
    if (pathname === `${BASE}/health`) return Response.json({ ok: true }, { headers: none })
    if (pathname === `${BASE}/race`) {
      if (!ORIGINS.test(req.headers.get('origin') ?? '')) return new Response('origin', { status: 403, headers: none })
      return srv.upgrade(req, { data: { from: req.headers.get('x-forwarded-for') ?? 'local', seat: null } }) ? undefined : new Response('upgrade', { status: 400, headers: none })
    }
    const page = pathname.startsWith(`${BASE}/`) ? pages.get(pathname.slice(BASE.length)) : undefined
    if (!page) return new Response('not found', { status: 404, headers: none })
    const zip = page.packed && /\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')
    return new Response(zip ? page.packed : page.body, { headers: { ...none, 'Content-Type': page.type, 'Cache-Control': page.keep ? 'public, max-age=3600' : 'no-cache', ...(page.packed ? { Vary: 'Accept-Encoding' } : {}), ...(zip ? { 'Content-Encoding': 'gzip' } : {}) } })
  },
  websocket: {
    maxPayloadLength: 4096,
    idleTimeout: 20,
    open(ws) {
      const n = held.get(ws.data.from) ?? 0
      held.set(ws.data.from, n + 1)
      if (n >= PER_ADDRESS && ws.data.from !== 'local') return ws.close(4001, 'full')
      ws.data.seat = rooms.seat(m => { ws.send(m) }, () => ws.close(1000, 'over'))
      ws.data.silent = setTimeout(() => { if (!ws.data.seat?.room) ws.terminate() }, 6000)
    },
    message(ws, raw) { if (ws.data.seat && !rooms.message(ws.data.seat, typeof raw === 'string' ? raw : new Uint8Array(raw))) ws.close(1008, 'no') },
    close(ws) {
      clearTimeout(ws.data.silent)
      const n = (held.get(ws.data.from) ?? 1) - 1
      if (n > 0) held.set(ws.data.from, n); else held.delete(ws.data.from)
      if (ws.data.seat) rooms.leave(ws.data.seat)
    },
  },
})
console.log(`kart on ${process.env.SOCKET ?? `127.0.0.1:${server.port}`}${BASE}/ with ${pages.size} files`)
