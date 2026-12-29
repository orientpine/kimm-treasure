import { gzipSync } from 'node:zlib'
import type { ServerWebSocket } from 'bun'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { DEADLINE } from '../shared/rules'
import { Door, MAX_BYTES, type Asker } from './door'
import { Game } from './game'
import { Laps } from './laps'
import { Rooms, type Seat } from './rooms'
import { Store } from './store'

/** The machine race on its own: another process, another folder, nothing shared with the treasure game or its records. */
const TRIAL = '/kimm-kart-test'
/** Where the public page asks. It answers questions and carries races but hands out no pages: the only one here is the trial build. */
const REAL = '/kimm-kart', PAGE = 'https://orientpine.github.io/kimm-treasure/'
const DIST = process.env.DIST_DIR ?? join(import.meta.dir, '../dist-kart')
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', webp: 'image/webp', jpg: 'image/jpeg', hdr: 'application/octet-stream', glb: 'model/gltf-binary' }

const DATA = process.env.DATA_DIR ?? join(import.meta.dir, '../data-kart')
mkdirSync(DATA, { recursive: true })
/** deploy/open.sh leaves this file among the records of the contest. */
const CONTEST = existsSync(join(DATA, 'contest'))
const laps = new Laps(), store = new Store(join(DATA, 'kart.sqlite'), laps.modes, laps.key)
// stored runs are read here, before anyone is racing
for (const mode of laps.modes) laps.copied('', store.others(mode, ''))
const door = new Door(new Game(store, laps, Number(process.env.DEADLINE_MS ?? DEADLINE)))

type Page = { body: Uint8Array<ArrayBuffer>; packed: Uint8Array<ArrayBuffer> | null; type: string; keep: boolean }
/** Every file is read once at the start; an address that is not in this table does not exist. */
const pages = new Map<string, Page>()
const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else { const body = new Uint8Array(readFileSync(p)), ext = f.split('.').pop()!; pages.set('/' + relative(DIST, p), { body, packed: ext === 'webp' || ext === 'jpg' ? null : new Uint8Array(gzipSync(body)), type: TYPES[ext] ?? 'application/octet-stream', keep: /-[a-z0-9]{8}\.(js|css)$/.test(f) || ext !== 'html' }) } } }
walk(DIST)
pages.set('/', pages.get('/kart.html')!)

/** The public tunnel lets about twenty connections in per address. Races may hold this many; the rest stays free for the page and for records. */
/** Lines above the limit that only someone coming back to a race may use: their dead line may still be counted. */
const SPARE = 4
const PER_ADDRESS = 12, MOST_LINES = 480
const ORIGINS = /^https:\/\/ori0a83\.taila51692\.ts\.net$|^https:\/\/orientpine\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/
/** One line per event in the journal, so that a broken race can be explained afterwards. Addresses are only told apart, never written down. */
const log = (what: string, more: object) => console.log(JSON.stringify({ at: new Date().toISOString(), what, ...more }))
const salt = crypto.randomUUID(), mask = (from: string) => Bun.hash(salt + from).toString(36).slice(0, 5), mb = () => Math.round(process.memoryUsage().rss / 1048576)
const rooms = new Rooms(undefined, undefined, log), held = new Map<string, number>()
let stepped = performance.now(), stall = 0
setInterval(() => { const now = performance.now(); stall = Math.max(stall, now - stepped); stepped = now; rooms.step() }, 15)
const lines = () => [...held.values()].reduce((a, b) => a + b, 0)
setInterval(() => { if (held.size || stall > 200) log('1분 상태', { lines: lines(), rooms: rooms.rooms.length, rss_mb: mb(), longest_stall_ms: Math.round(stall) }); stall = 0 }, 60_000)
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => { log('서버가 꺼짐', { signal: s, lines: lines(), rooms: rooms.rooms.length, rss_mb: mb() }); process.exit(0) })
for (const s of ['uncaughtException', 'unhandledRejection'] as const) process.on(s, e => { log('서버 오류', { kind: s, error: String((e as Error)?.stack ?? e).slice(0, 900) }); process.exit(1) })

type Racer = { kind: 'race'; from: string; seat: Seat | null; silent?: Timer; born: number; heard: number; spare: boolean; by: string }
type Sock = Racer | (Asker & { kind: 'ask' })
/** Bun types a socket by the whole union; the kind says which half it is. */
const asking = (ws: ServerWebSocket<Sock>) => (ws.data.kind === 'ask' ? (ws as unknown as ServerWebSocket<Asker>) : null), racing = (ws: ServerWebSocket<Sock>) => ws as unknown as ServerWebSocket<Racer>
const server = Bun.serve<Sock>({
  ...(process.env.SOCKET ? { unix: process.env.SOCKET } : { hostname: '127.0.0.1', port: Number(process.env.PORT ?? 8841) }),
  fetch(req, srv) {
    const { pathname } = new URL(req.url), none = { 'X-Robots-Tag': 'noindex, nofollow' }
    const base = [TRIAL, REAL].find(b => pathname === b || pathname.startsWith(`${b}/`))
    if (!base) return new Response('not found', { status: 404, headers: none })
    if (pathname === `${base}/health`) return Response.json({ ok: true }, { headers: none })
    // once the contest is open, links to the trial lead there, and a trial page still open on a phone gets no line
    if (base === TRIAL && CONTEST) return new Response(null, { status: 302, headers: { ...none, Location: PAGE } })
    if (pathname === TRIAL) return new Response(null, { status: 302, headers: { ...none, Location: `${TRIAL}/` } })
    if (pathname === `${base}/race` || pathname === `${base}/ws`) {
      if (!ORIGINS.test(req.headers.get('origin') ?? '')) return new Response('origin', { status: 403, headers: none })
      const from = req.headers.get('x-forwarded-for') ?? 'local'
      if (pathname.endsWith('/ws')) return door.allow(from) ? (srv.upgrade(req, { data: { kind: 'ask', from, asked: 0 } }) ? undefined : new Response('upgrade', { status: 400, headers: none })) : new Response('busy', { status: 503, headers: none })
      if (!door.allow(from) || lines() >= MOST_LINES) return new Response('busy', { status: 503, headers: none })
      return srv.upgrade(req, { data: { kind: 'race', from, seat: null, born: performance.now(), heard: performance.now(), spare: false, by: '' } }) ? undefined : new Response('upgrade', { status: 400, headers: none })
    }
    const page = base === TRIAL ? pages.get(pathname.slice(TRIAL.length)) : undefined
    if (!page) return new Response('not found', { status: 404, headers: none })
    const zip = page.packed && /\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')
    return new Response(zip ? page.packed : page.body, { headers: { ...none, 'Content-Type': page.type, 'Cache-Control': page.keep ? 'public, max-age=3600' : 'no-cache', ...(page.packed ? { Vary: 'Accept-Encoding' } : {}), ...(zip ? { 'Content-Encoding': 'gzip' } : {}) } })
  },
  websocket: {
    maxPayloadLength: MAX_BYTES,
    perMessageDeflate: true,
    idleTimeout: 20,
    open(any) {
      const q = asking(any), ws = racing(any)
      if (q) return door.open(q)
      const n = held.get(ws.data.from) ?? 0
      held.set(ws.data.from, n + 1)
      ws.data.spare = n >= PER_ADDRESS && ws.data.from !== 'local'
      if (ws.data.spare && n >= PER_ADDRESS + SPARE) { ws.data.by = '서버: 한 주소 자리 참'; return ws.close(4001, 'full') }
      ws.data.seat = rooms.seat(m => { ws.send(m) }, () => { ws.data.by ||= '서버: 경주 끝 또는 새 연결로 바뀜'; ws.close(1000, 'over') })
      ws.data.silent = setTimeout(() => { if (!ws.data.seat?.room && !ws.data.seat?.stands) { ws.data.by = '서버: 아무 말 없음'; ws.terminate() } }, 6000)
    },
    message(any, raw) {
      const q = asking(any), ws = racing(any)
      if (q) return door.message(q, raw)
      if (raw.length > 4096) return ws.close(1009, 'long')
      ws.data.heard = performance.now()
      if (ws.data.spare && !(typeof raw === 'string' && raw.startsWith('{"t":"back"'))) { ws.data.by = '서버: 한 주소 자리 참'; return ws.close(4001, 'full') }
      ws.data.spare = false
      let fine = false
      // one strange message must not cost everyone else their race
      try { fine = !ws.data.seat || rooms.message(ws.data.seat, typeof raw === 'string' ? raw : new Uint8Array(raw)) } catch (e) { log('말을 다루다 오류', { error: String((e as Error)?.stack ?? e).slice(0, 600) }) }
      if (!fine) { ws.data.by ||= '서버: 받을 수 없는 말'; ws.close(1008, 'no') }
    },
    close(any, code, reason) {
      const q = asking(any), ws = racing(any)
      if (q) return door.close(q)
      clearTimeout(ws.data.silent)
      const now = performance.now(), s = ws.data.seat?.stands ?? ws.data.seat, race = s?.room?.race
      log('연결 닫힘', { by: ws.data.by || '폰이나 터널', code, reason, lived_s: Math.round((now - ws.data.born) / 100) / 10, quiet_ms: Math.round(now - ws.data.heard), unsent_bytes: ws.getBufferedAmount(), who: mask(ws.data.from), racing: !!race, tick: race?.tick ?? null, lines: lines(), rooms: rooms.rooms.length, rss_mb: mb() })
      const n = (held.get(ws.data.from) ?? 1) - 1
      if (n > 0) held.set(ws.data.from, n); else held.delete(ws.data.from)
      if (ws.data.seat) rooms.leave(ws.data.seat)
    },
  },
})
log('서버가 켜짐', { rss_mb: mb() })
console.log(`kart on ${process.env.SOCKET || `127.0.0.1:${server.port}`}${TRIAL}/ with ${pages.size} files`)
