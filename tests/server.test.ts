import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const data = mkdtempSync(join(tmpdir(), 'kimm-')), made: Bun.Subprocess[] = []
afterAll(async () => { for (const p of made) { p.kill(); await p.exited } rmSync(data, { recursive: true }) })

const boot = async (local: string, env: Record<string, string> = {}) => {
  const p = Bun.spawn(['bun', join(import.meta.dir, '../server/main.ts')], { env: { ...process.env, SOCKET: undefined, PORT: '0', DATA_DIR: join(data, `local${local}`), ALLOW_LOCAL: local, ...env }, stdout: 'pipe', stderr: 'inherit' })
  made.push(p)
  for await (const chunk of p.stdout) return `http://${/127\.0\.0\.1:\d+/.exec(new TextDecoder().decode(chunk))![0]}`
  throw new Error('the server never came up')
}

test.each(['0', '1'])('no address reaches a file outside the page (local server: %s)', async local => {
  const at = await boot(local), status = async (path: string) => (await fetch(at + path)).status
  expect(await status('/kimm-treasure/health')).toBe(200)
  const up = ['../server/main.ts', '..%2fserver%2fmain.ts', '%2e%2e/server/main.ts', '%2e%2e%2fserver%2fmain.ts', '..%5cserver%5cmain.ts', '../package.json', '..%2fpackage.json', '%']
  for (const path of up.flatMap(u => [`/kimm-treasure${u}`, `/kimm-treasure/${u}`, `/kimm-treasure/kimm-treasure${u}`, `/${u}`])) expect([path, await status(path)]).toEqual([path, 404])
})

test('the socket answers one question from the game page and nothing else', async () => {
  const at = await boot('1'), url = `${at.replace('http', 'ws')}/kimm-treasure/ws`
  const talk = (say: string[], origin = at) => new Promise<{ heard: { t: string }[]; code: number }>(done => {
    const ws = new WebSocket(url, { headers: { origin } } as never), heard: { t: string }[] = []
    ws.onopen = () => say.forEach(s => ws.send(s))
    ws.onmessage = e => heard.push(JSON.parse(e.data))
    ws.onclose = e => done({ heard, code: e.code })
  })
  const boards = JSON.stringify({ t: 'boards' })
  expect(await talk([JSON.stringify({ t: 'join', nick: '소켓손님' })])).toMatchObject({ heard: [{ t: 'welcome', nick: '소켓손님' }], code: 1000 })
  expect((await talk([boards, boards])).heard).toHaveLength(1)
  expect(await talk(['{'])).toEqual({ heard: [], code: 1007 })
  expect((await talk([boards], 'https://example.com')).heard).toEqual([])
  expect((await fetch(`${at}/kimm-treasure/ws`, { headers: { origin: 'https://example.com' } })).status).toBe(403)
})

test('a connection that never asks anything is let go', async () => {
  const at = await boot('1', { QUIET_MS: '600' }), ws = new WebSocket(`${at.replace('http', 'ws')}/kimm-treasure/ws`, { headers: { origin: at } } as never)
  const opened = await new Promise<number>(done => { ws.onopen = () => done(performance.now()) })
  await new Promise(done => { ws.onclose = done })
  expect(performance.now() - opened).toBeGreaterThan(500)
})

test('an address that asked far too often is let in again as soon as it slows down', async () => {
  const at = await boot('1'), knock = async () => (await fetch(`${at}/kimm-treasure/ws`, { headers: { origin: at } })).status
  const codes: number[] = []
  while (!codes.includes(503) && codes.length < 5000) codes.push(...await Promise.all(Array.from({ length: 100 }, knock)))
  for (let i = 0; i < 5; i++) await Promise.all(Array.from({ length: 200 }, knock))
  expect(codes).toContain(503)
  await Bun.sleep(300)
  expect(await knock()).toBe(400)
}, 15_000)

test('one address cannot register nicknames without end, and existing players are not held up by it', async () => {
  const at = await boot('1'), say = (m: object) => new Promise<{ t: string; why?: string }>(done => {
    const ws = new WebSocket(`${at.replace('http', 'ws')}/kimm-treasure/ws`, { headers: { origin: at } } as never)
    ws.onopen = () => ws.send(JSON.stringify(m))
    ws.onmessage = e => done(JSON.parse(e.data))
  })
  const heard: string[] = []
  for (let i = 0; i < 320; i += 40) heard.push(...(await Promise.all(Array.from({ length: 40 }, (_, k) => say({ t: 'join', nick: `손님${i + k}` })))).map(a => a.t))
  expect(heard.slice(0, 300).every(t => t === 'welcome')).toBe(true)
  expect(heard).toContain('nope')
  expect((await say({ t: 'boards' })).t).toBe('boards')
}, 20_000)
