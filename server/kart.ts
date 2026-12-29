import { gzipSync } from 'node:zlib'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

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

const server = Bun.serve({
  ...(process.env.SOCKET ? { unix: process.env.SOCKET } : { hostname: '127.0.0.1', port: Number(process.env.PORT ?? 8841) }),
  fetch(req) {
    const { pathname } = new URL(req.url), none = { 'X-Robots-Tag': 'noindex, nofollow' }
    if (pathname === BASE) return new Response(null, { status: 302, headers: { ...none, Location: `${BASE}/` } })
    if (pathname === `${BASE}/health`) return Response.json({ ok: true }, { headers: none })
    const page = pathname.startsWith(`${BASE}/`) ? pages.get(pathname.slice(BASE.length)) : undefined
    if (!page) return new Response('not found', { status: 404, headers: none })
    const zip = page.packed && /\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')
    return new Response(zip ? page.packed : page.body, { headers: { ...none, 'Content-Type': page.type, 'Cache-Control': page.keep ? 'public, max-age=3600' : 'no-cache', ...(page.packed ? { Vary: 'Accept-Encoding' } : {}), ...(zip ? { 'Content-Encoding': 'gzip' } : {}) } })
  },
})
console.log(`kart on ${process.env.SOCKET ?? `127.0.0.1:${server.port}`}${BASE}/ with ${pages.size} files`)
