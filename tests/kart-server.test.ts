import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
const enter = (from: string, n = 0) => line('/race', from, { t: 'join', course: 'campus', nick: `손님${n}`, kind: 0 })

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
  expect((await enterFrom('https://evil.example').closed).code).not.toBe(1000)
})
const enterFrom = (as: string) => line('/race', '5.5.5.5', { t: 'join', course: 'campus', nick: '손님', kind: 0 }, as)

test('one address holds twelve race lines, still gets its questions answered, and a freed place can be taken again', async () => {
  const all = Array.from({ length: 12 }, (_, i) => enter('9.9.9.9', i))
  expect((await Promise.all(all.map(l => l.first))).every(m => m.includes('lobby'))).toBe(true)
  expect(await enter('9.9.9.9', 13).closed).toEqual({ code: 4001, reason: 'full' })
  // someone coming back to a race gets past the limit, though a key nobody has ends it
  expect((await line('/race', '9.9.9.9', { t: 'back', key: 'x', why: 'x' }).closed).code).toBe(1008)
  expect(await enter('8.8.8.8').first).toContain('lobby')
  const asked = line('/ws', '9.9.9.9', { t: 'boards' })
  expect(JSON.parse(await asked.first)).toMatchObject({ t: 'boards', phase: 'open' })
  all[0].ws.close()
  await all[0].closed
  expect(await enter('9.9.9.9', 14).first).toContain('lobby')
})

test('strange values close their own line and nobody else is hurt', async () => {
  const trick = { toString: 1, valueOf: 1 }, good = enter('6.6.6.6')
  await good.first
  await line('/race', '6.6.6.7', { t: 'join', course: trick, nick: '손님', kind: 0 }).closed
  for (const q of [{ t: 'go', run: 'x', ago: trick }, { t: 'ghost', mode: trick, who: trick }, { t: 'start', token: trick, mode: trick }, { t: 'finish', token: 'x', run: trick, trace: trick }]) await line('/ws', '6.6.6.8', q).closed
  expect(good.ws.readyState).toBe(1)
  expect((await fetch(`http://${at}/health`)).status).toBe(200)
})

test('a line that talks too much at once is cut', async () => {
  const l = enter('7.7.7.7')
  await l.first
  l.ws.send('x'.repeat(5000))
  expect((await l.closed).code).toBe(1009)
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
