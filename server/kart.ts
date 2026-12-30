import { gzipSync } from 'node:zlib'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { DEADLINE, GRACE_MS } from '../shared/rules'
import { Door, MAX_BYTES, type Asker } from './door'
import { Duels, type Line } from './duels'
import { DUEL_PATH, MOVED } from '../shared/duel'
import type { ServerWebSocket } from 'bun'
import { Game } from './game'
import { Laps } from './laps'
import { keepLine, keepLoad } from './loads'
import { Store } from './store'

/** The machine race on its own: another process, another folder, nothing shared with the treasure game or its records. */
const TRIAL = process.env.TRIAL ?? '/kimm-kart-test'
/** Where the public page asks. It answers questions but hands out no pages: the only one here is the trial build. */
const REAL = '/kimm-kart', PAGE = 'https://orientpine.github.io/kimm-treasure/'
const DIST = process.env.DIST_DIR ?? join(import.meta.dir, '../dist-kart')
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', webp: 'image/webp', jpg: 'image/jpeg', hdr: 'application/octet-stream', glb: 'model/gltf-binary' }

const DATA = process.env.DATA_DIR ?? join(import.meta.dir, '../data-kart')
mkdirSync(DATA, { recursive: true })
/** deploy/open.sh leaves this file among the records of the contest. */
const CONTEST = existsSync(join(DATA, 'contest'))
const laps = new Laps(), store = new Store(join(DATA, 'kart.sqlite'), laps.modes, laps.key)
// stored runs are read here, before anyone is waiting
for (const mode of laps.modes) laps.copied('', store.others(mode, ''))
const deadline = Number(process.env.DEADLINE_MS ?? DEADLINE), door = new Door(new Game(store, laps, deadline), CONTEST ? undefined : load => keepLoad(join(DATA, 'perf.jsonl'), load))

type Page = { body: Uint8Array<ArrayBuffer>; packed: Uint8Array<ArrayBuffer> | null; type: string; keep: boolean }
/** Every file is read once at the start; an address that is not in this table does not exist. */
const pages = new Map<string, Page>()
const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else { const body = new Uint8Array(readFileSync(p)), ext = f.split('.').pop()!; pages.set('/' + relative(DIST, p), { body, packed: ext === 'webp' || ext === 'jpg' ? null : new Uint8Array(gzipSync(body)), type: TYPES[ext] ?? 'application/octet-stream', keep: /-[a-z0-9]{8}\.(js|css)$/.test(f) || ext !== 'html' }) } } }
walk(DIST)
pages.set('/', pages.get('/kart.html')!)

const ORIGINS = /^https:\/\/ori0a83\.taila51692\.ts\.net$|^https:\/\/orientpine\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/
/** One line per event in the journal, so that trouble can be explained afterwards. */
const log = (what: string, more: object) => console.log(JSON.stringify({ at: new Date().toISOString(), what, ...more }))
/** The records as they stood at the deadline, and once more when no late run can arrive any longer. Made once each, also by a server that was off at that moment. */
const seal = () => { for (const [name, at] of [['deadline', deadline], ['final', deadline + GRACE_MS + 1000]] as const) { const file = join(DATA, `${name}-${deadline}.sqlite`); if (Date.now() < at || existsSync(file)) continue; try { rmSync(`${file}.part`, { force: true }); store.copy(`${file}.part`); renameSync(`${file}.part`, file); log('마감 백업', { file }) } catch (e) { log('마감 백업 실패, 다시 해 봄', { error: String(e).slice(0, 300) }) } } }
seal(); setInterval(seal, 5000)
const mb = () => Math.round(process.memoryUsage().rss / 1048576)
let beat = performance.now(), stall = 0
setInterval(() => { const now = performance.now(); stall = Math.max(stall, now - beat - 50); beat = now }, 50)
setInterval(() => { if (stall > 200) log('오래 멈춤', { rss_mb: mb(), longest_stall_ms: Math.round(stall) }); stall = 0 }, 60_000)
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => { log('서버가 꺼짐', { signal: s, rss_mb: mb() }); process.exit(0) })
for (const s of ['uncaughtException', 'unhandledRejection'] as const) process.on(s, e => { log('서버 오류', { kind: s, error: String((e as Error)?.stack ?? e).slice(0, 900) }); process.exit(1) })

/** The tunnel lets about twenty connections of one address in at a time. Friends who race hold one each for as long as they are together, so some are left for everybody else's questions. */
const PER_ADDRESS = 15
type Friend = { from: string; line: Line | null; full: boolean; phone: string }
/** The kind of phone and browser in two words; nothing that could tell one person from another. */
const kindOf = (ua: string) => `${/iPhone|iPad/.test(ua) ? '아이폰' : /Android/.test(ua) ? '안드로이드' : '컴퓨터'} ${/KAKAOTALK/i.test(ua) ? '카톡' : /SamsungBrowser/.test(ua) ? '삼성' : /CriOS|Chrome/.test(ua) ? '크롬' : /Safari/.test(ua) ? '사파리' : /Firefox/.test(ua) ? '파이어폭스' : '다른 앱'}`
const held = new Map<string, number>()
/** Only the page for friends keeps races going; the contest's server carries nothing of it. */
const friends = async () => {
  const { plan, warm } = await import('./layout'), duels = new Duels(plan, undefined, undefined, (room, did, more) => { try { keepLine(join(DATA, 'rooms.jsonl'), { room, did, ...more }) } catch (e) { wrong(e) } }), wrong = (e: unknown) => log('대전 오류', { error: String((e as Error)?.stack ?? e).slice(0, 900) })
  setInterval(() => { try { duels.step(wrong) } catch (e) { wrong(e) } }, 1000 / 60).unref()
  const w = warm(), more = () => { if (!w.next().done) setTimeout(more, 60) }
  setTimeout(more, 500)
  return duels
}
const duels = TRIAL === DUEL_PATH ? await friends() : null
const friend = (ws: ServerWebSocket<Asker | Friend>) => ('line' in ws.data ? (ws as ServerWebSocket<Friend>) : null), asker = (ws: ServerWebSocket<Asker | Friend>) => ws as ServerWebSocket<Asker>

const server = Bun.serve<Asker | Friend>({
  ...(process.env.SOCKET ? { unix: process.env.SOCKET } : { hostname: '127.0.0.1', port: Number(process.env.PORT ?? 8841) }),
  fetch(req, srv) {
    const { pathname } = new URL(req.url), none = { 'X-Robots-Tag': 'noindex, nofollow' }
    const base = [TRIAL, REAL].find(b => pathname === b || pathname.startsWith(`${b}/`))
    if (!base) return new Response('not found', { status: 404, headers: none })
    if (pathname === `${base}/health`) return Response.json({ ok: true }, { headers: none })
    // once the contest is open, links to the trial lead there, and a trial page still open on a phone gets no line
    if (base === TRIAL && CONTEST) return new Response(null, { status: 302, headers: { ...none, Location: PAGE } })
    if (pathname === TRIAL) return new Response(null, { status: 302, headers: { ...none, Location: `${TRIAL}/` } })
    if (pathname === `${base}/ws` || (duels && pathname === `${base}/duel` && base === DUEL_PATH)) {
      if (!ORIGINS.test(req.headers.get('origin') ?? '')) return new Response('origin', { status: 403, headers: none })
      const from = req.headers.get('x-forwarded-for') ?? 'local'
      if (!door.allow(from)) return new Response('busy', { status: 503, headers: none })
      return srv.upgrade(req, { data: pathname.endsWith('/duel') ? { from, line: null, full: false, phone: kindOf(req.headers.get('user-agent') ?? '') } : { from, asked: 0 } }) ? undefined : new Response('upgrade', { status: 400, headers: none })
    }
    const page = base === TRIAL ? pages.get(pathname.slice(TRIAL.length)) : undefined
    if (!page) return new Response('not found', { status: 404, headers: none })
    const zip = page.packed && /\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')
    return new Response(zip ? page.packed : page.body, { headers: { ...none, 'Content-Type': page.type, 'Cache-Control': page.keep ? 'public, max-age=3600' : 'no-cache', ...(page.packed ? { Vary: 'Accept-Encoding' } : {}), ...(zip ? { 'Content-Encoding': 'gzip' } : {}) } })
  },
  websocket: {
    maxPayloadLength: MAX_BYTES, perMessageDeflate: true, idleTimeout: 20,
    open: any => {
      const ws = friend(any)
      if (!ws) return door.open(asker(any))
      const { from } = ws.data, n = (held.get(from) ?? 0) + 1
      held.set(from, n)
      if (n > PER_ADDRESS && from !== 'local') { ws.data.full = true; ws.send(JSON.stringify({ t: 'no', why: '이 와이파이에서는 대전 자리가 찼어요. LTE로 바꾸면 들어올 수 있어요.' })); return ws.close(4001, 'full') }
      // a phone that hears too slowly gets fewer pictures of the race, not all of them late
      ws.data.line = duels!.line(m => { if (typeof m === 'string' || ws.getBufferedAmount() < 6000) ws.send(m) }, () => ws.close(MOVED, 'moved'), ws.data.phone)
      // a line that never comes into any room must not hold one of the few its address has
      setTimeout(() => { if (ws.data.line && !ws.data.line.seat) ws.close(1000, 'quiet') }, 15_000).unref()
    },
    message: (any, raw) => {
      const ws = friend(any)
      if (!ws) return door.message(asker(any), raw)
      let fine = false
      // one strange word must not cost everyone else their race
      try { fine = !!ws.data.line && duels!.message(ws.data.line, typeof raw === 'string' ? raw : new Uint8Array(raw)) } catch (e) { log('대전 말을 다루다 오류', { error: String((e as Error)?.stack ?? e).slice(0, 600) }) }
      if (!fine && !ws.data.full) ws.close(1008, 'no')
    },
    close: any => {
      const ws = friend(any)
      if (!ws) return door.close(asker(any))
      const n = (held.get(ws.data.from) ?? 1) - 1
      if (n > 0) held.set(ws.data.from, n); else held.delete(ws.data.from)
      if (ws.data.line) duels!.leave(ws.data.line)
    },
  },
})
log('서버가 켜짐', { rss_mb: mb() })
console.log(`kart on ${process.env.SOCKET || `127.0.0.1:${server.port}`}${TRIAL}/ with ${pages.size} files`)
