import { Database } from 'bun:sqlite'
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const box = mkdtempSync(join(tmpdir(), 'kart-'))
let at = '', origin = '', server: ReturnType<typeof Bun.spawn>
beforeAll(async () => {
  mkdirSync(join(box, 'dist')); writeFileSync(join(box, 'dist/kart.html'), '<title>race</title>'); writeFileSync(join(box, 'dist/og-kart.jpg'), 'x'); writeFileSync(join(box, 'secret.txt'), 'no')
  const p = Bun.spawn(['bun', join(import.meta.dir, '../server/kart.ts')], { env: { ...process.env, PORT: '0', SOCKET: '', DEADLINE_MS: String(Date.now() + 3_600_000), DATA_DIR: join(box, 'data'), DIST_DIR: join(box, 'dist') }, stdout: 'pipe', stderr: 'inherit' })
  server = p
  for await (const line of p.stdout.pipeThrough(new TextDecoderStream())) { const m = line.match(/kart on (127\.0\.0\.1:\d+)/); if (m) { origin = `http://${m[1]}`; at = `${m[1]}/kimm-kart-test`; break } }
})
afterAll(() => { server.kill(); rmSync(box, { recursive: true }) })

type Line = { ws: WebSocket; first: Promise<string>; closed: Promise<{ code: number; reason: string }> }
const line = (path: string, from: string, say: object, as = ''): Line => {
  const ws = new WebSocket(`ws://${at}${path}`, { headers: { origin: as || origin, 'x-forwarded-for': from } } as never)
  ws.onopen = () => ws.send(JSON.stringify(say))
  return { ws, first: new Promise(done => { ws.onmessage = e => done(String(e.data)) }), closed: new Promise(done => { ws.onclose = e => done({ code: e.code, reason: e.reason }) }) }
}

test('the page is served, kept out of search engines, and nothing beside it', async () => {
  const page = await fetch(`http://${at}/`)
  expect(await page.text()).toContain('race')
  expect(page.headers.get('x-robots-tag')).toContain('noindex')
  // link previews only show what is served as a picture
  expect((await fetch(`http://${at}/og-kart.jpg`)).headers.get('content-type')).toBe('image/jpeg')
  for (const p of ['/', '/index.html', '/kart.html']) expect((await fetch(`${origin}/kimm-kart${p}`)).status).toBe(404)
  expect((await fetch(`${origin}/kimm-kart/health`)).status).toBe(200)
  for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/data/kart.sqlite', '/kart.sqlite']) expect((await fetch(`http://${at}${p}`)).status).toBe(404)
})

test('another site cannot open a line', async () => {
  expect((await line('/ws', '5.5.5.5', { t: 'boards' }, 'https://evil.example').closed).code).not.toBe(1000)
})

test('questions are answered, strange ones close their own line and nobody else is hurt', async () => {
  const good = line('/ws', '6.6.6.6', { t: 'boards' }), trick = { toString: 1, valueOf: 1 }
  expect(JSON.parse(await good.first)).toMatchObject({ t: 'boards', phase: 'open' })
  for (const q of [{ t: 'go', run: 'x', ago: trick }, { t: 'ghost', mode: trick, who: trick }, { t: 'start', token: trick, mode: trick }, { t: 'finish', token: 'x', run: trick, trace: trick }]) await line('/ws', '6.6.6.8', q).closed
  expect(JSON.parse(await line('/ws', '6.6.6.6', { t: 'boards' }).first)).toMatchObject({ t: 'boards' })
  expect((await fetch(`http://${at}/health`)).status).toBe(200)
  // racing side by side is gone; a page left open from then gets no line
  expect((await fetch(`http://${at}/race`, { headers: { origin } })).status).toBe(404)
})

test('once the contest is open, trial links lead to the real page and a trial page left open gets no line', async () => {
  const data = join(box, 'contest'); mkdirSync(data); writeFileSync(join(data, 'contest'), 'rules')
  const p = Bun.spawn(['bun', join(import.meta.dir, '../server/kart.ts')], { env: { ...process.env, PORT: '0', SOCKET: '', DATA_DIR: data, DIST_DIR: join(box, 'dist') }, stdout: 'pipe', stderr: 'inherit' })
  let there = ''
  for await (const text of p.stdout.pipeThrough(new TextDecoderStream())) { const m = text.match(/kart on (127\.0\.0\.1:\d+)/); if (m) { there = `http://${m[1]}`; break } }
  for (const path of ['', '/', '/race', '/ws', '/kart.html']) {
    const r = await fetch(`${there}/kimm-kart-test${path}`, { redirect: 'manual' })
    expect([r.status, r.headers.get('location')]).toEqual([302, 'https://orientpine.github.io/kimm-treasure/'])
  }
  for (const path of ['/kimm-kart-test/health', '/kimm-kart/health']) expect((await fetch(there + path)).status).toBe(200)
  p.kill()
})

test('the records are copied by themselves when the deadline passes, and once more when it is all over', async () => {
  const data = join(box, 'late'), ended = Date.now() - 3_600_000
  const p = Bun.spawn(['bun', join(import.meta.dir, '../server/kart.ts')], { env: { ...process.env, PORT: '0', SOCKET: '', DATA_DIR: data, DIST_DIR: join(box, 'dist'), DEADLINE_MS: String(ended) }, stdout: 'pipe', stderr: 'inherit' })
  for await (const text of p.stdout.pipeThrough(new TextDecoderStream())) if (text.includes('kart on')) break
  p.kill()
  for (const name of ['deadline', 'final']) expect(new Database(join(data, `${name}-${ended}.sqlite`), { readonly: true }).query('SELECT count(*) n FROM players').get()).toEqual({ n: 0 })
})

test('the trial keeps how smoothly it ran, the contest does not', async () => {
  const load = { frames: 500, ms: 33.4, late: [], bins: [], nick: '누구' }, kept = join(box, 'data/perf.jsonl')
  await line('/ws', '8.8.8.8', { t: 'perf', load }).closed
  const row = JSON.parse(readFileSync(kept, 'utf8').trim())
  expect(row).toMatchObject({ frames: 500, ms: 33.4 })
  expect(row).not.toHaveProperty('nick')
  const data = join(box, 'contest-data')
  mkdirSync(data); writeFileSync(join(data, 'contest'), 'x')
  const p = Bun.spawn(['bun', join(import.meta.dir, '../server/kart.ts')], { env: { ...process.env, PORT: '0', SOCKET: '', DATA_DIR: data, DIST_DIR: join(box, 'dist') }, stdout: 'pipe' })
  let port = ''
  for await (const l of p.stdout.pipeThrough(new TextDecoderStream())) { const m = l.match(/kart on 127\.0\.0\.1:(\d+)/); if (m) { port = m[1]; break } }
  const ws = new WebSocket(`ws://127.0.0.1:${port}/kimm-kart/ws`, { headers: { origin: 'https://orientpine.github.io' } } as never)
  ws.onopen = () => ws.send(JSON.stringify({ t: 'perf', load }))
  await new Promise(done => { ws.onclose = done })
  p.kill()
  expect(existsSync(join(data, 'perf.jsonl'))).toBe(false)
}, 20_000)
