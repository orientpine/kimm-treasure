import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DUEL_PATH, type Hear } from '../shared/duel'

const box = mkdtempSync(join(tmpdir(), 'duel-')), servers: ReturnType<typeof Bun.spawn>[] = []
const serve = async (trial: string) => {
  const data = join(box, trial.replaceAll('/', '')); mkdirSync(join(data, 'dist'), { recursive: true }); writeFileSync(join(data, 'dist/kart.html'), 'race')
  const p = Bun.spawn(['bun', join(import.meta.dir, '../server/kart.ts')], { env: { ...process.env, PORT: '0', SOCKET: '', TRIAL: trial, DATA_DIR: data, DIST_DIR: join(data, 'dist') }, stdout: 'pipe', stderr: 'inherit' })
  servers.push(p)
  for await (const line of p.stdout.pipeThrough(new TextDecoderStream())) { const m = line.match(/kart on (127\.0\.0\.1:\d+)/); if (m) return m[1] }
  throw new Error('no server')
}
let duel = '', other = ''
beforeAll(async () => { [duel, other] = await Promise.all([serve(DUEL_PATH), serve('/kimm-kart-test')]) }, 20_000)
afterAll(() => { for (const p of servers) p.kill(); rmSync(box, { recursive: true }) })

const line = (at: string, path: string, from: string, origin = `http://${at}`) => {
  const ws = new WebSocket(`ws://${at}${path}`, { headers: { origin, 'x-forwarded-for': from } } as never)
  ws.onopen = () => ws.send(JSON.stringify({ t: 'open', nick: '가온', kind: 0 }))
  return { ws, first: new Promise<Hear | null>(done => { ws.onmessage = e => done(JSON.parse(String(e.data))); ws.onclose = () => done(null) }) }
}

test('a room opens over a real line, on the page for friends only and from that page only', async () => {
  expect(await line(duel, `${DUEL_PATH}/duel`, '1.1.1.1').first).toMatchObject({ t: 'room', you: 0, list: [{ nick: '가온' }] })
  const kept = readFileSync(join(box, 'kimm-duel-test/rooms.jsonl'), 'utf8')
  expect(JSON.parse(kept.split('\n')[0])).toMatchObject({ room: 1, did: '만듦', phone: expect.any(String) })
  for (const secret of ['1.1.1.1', '가온']) expect(kept).not.toContain(secret)
  expect(await line(duel, `${DUEL_PATH}/duel`, '1.1.1.2', 'https://evil.example').first).toBeNull()
  for (const [at, path] of [[other, '/kimm-kart-test/duel'], [other, '/kimm-kart/duel'], [duel, '/kimm-kart/duel']]) expect(await line(at, path, '1.1.1.3').first).toBeNull()
})

test('one address holds only so many lines, and whoever comes too late is told why', async () => {
  const held = Array.from({ length: 15 }, () => line(duel, `${DUEL_PATH}/duel`, '2.2.2.2'))
  expect((await Promise.all(held.map(l => l.first))).every(m => m?.t === 'room')).toBe(true)
  expect(await line(duel, `${DUEL_PATH}/duel`, '2.2.2.2').first).toMatchObject({ t: 'no', why: expect.stringContaining('와이파이') })
  expect(await line(duel, `${DUEL_PATH}/duel`, '2.2.2.3').first).toMatchObject({ t: 'room' })
  for (const l of held) l.ws.close()
})
