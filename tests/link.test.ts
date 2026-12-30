import { afterAll, beforeAll, expect, test } from 'bun:test'
import type { Say } from '../shared/wire'
import { Link, type Ears } from '../src/kart/link'

type Line = { send: (m: string) => void; close: (code: number, why: string) => void }
let said: Say[] = [], lines: Line[] = [], heardOne = () => {}, dead = false
const server = Bun.serve({
  hostname: '127.0.0.1', port: 0,
  fetch: (req, srv) => (!dead && srv.upgrade(req) ? undefined : new Response('no', { status: 503 })),
  websocket: { open(ws) { lines.push(ws as unknown as Line) }, message(_, m) { if (typeof m === 'string') { said.push(JSON.parse(m)); heardOne() } } },
})
beforeAll(() => { Object.assign(globalThis, { window: globalThis, document: { visibilityState: 'visible' } }) })
afterAll(() => { server.stop(true); Reflect.deleteProperty(globalThis, 'window'); Reflect.deleteProperty(globalThis, 'document') })

const until = (ok: () => boolean) => new Promise<void>(done => { heardOne = () => { if (ok()) done() }; heardOne() })
/** A line that is already in a race. */
const racing = async () => {
  said = []; lines = []; dead = false
  const calls: string[] = [], wake: Record<string, () => void> = {}, once = (name: string) => new Promise<void>(done => { wake[name] = done })
  const ears = Object.fromEntries(['lobby', 'start', 'put', 'did', 'left', 'over', 'shaky', 'back', 'lost'].map(n => [n, () => { calls.push(n); wake[n]?.() }])) as unknown as Ears
  const start = once('start'), link = new Link(`ws://127.0.0.1:${server.port}/race`, { t: 'join', course: 'campus', nick: '나', kind: 0 }, ears)
  await until(() => said.some(m => m.t === 'join'))
  lines[0].send(JSON.stringify({ t: 'start', you: 0, key: 'my-key', seed: 1, go: 0, now: 0, list: [] }))
  await start
  return { link, calls, once }
}
const did = () => said.filter(m => m.t === 'did')

test('a broken line comes back to the same place and says once what it could not say meanwhile', async () => {
  const { link, calls, once } = await racing(), shaky = once('shaky'), back = once('back')
  lines[0].close(1011, 'cut')
  await shaky
  link.did([{ t: 'took', who: 0, box: 3 }])
  await until(() => said.some(m => m.t === 'back'))
  expect(said.find(m => m.t === 'back')).toMatchObject({ key: 'my-key' })
  expect(did()).toHaveLength(0)
  lines[1].send(JSON.stringify({ t: 'back' }))
  await back
  link.did([{ t: 'took', who: 0, box: 4 }])
  await until(() => did().length === 2)
  expect(did()).toEqual([3, 4].map(box => ({ t: 'did', list: [{ t: 'took', who: 0, box }] })))
  expect(calls).not.toContain('lost')
  link.close()
})

test('a line that stays broken is given up once', async () => {
  const { link, calls, once } = await racing(), lost = once('lost')
  dead = true
  lines[0].close(1011, 'cut')
  await lost
  expect(link.racing).toBe(false)
  expect(calls.filter(c => c === 'lost' || c === 'shaky')).toEqual(['shaky', 'lost'])
})
