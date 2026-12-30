import { afterAll, beforeEach, expect, test } from 'bun:test'
import type { Hear, Say } from '../shared/duel'

// a phone and a server with a clock each, and a road between them that takes as long as it is told
let phone = 0, server = 0, there = 20, back = 20
const was = { WebSocket: globalThis.WebSocket, window: (globalThis as { window?: unknown }).window, now: performance.now, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval }
const ticks = new Map<number, { f: () => void; every: number; at: number }>()
const later: (() => void)[] = []
let ids = 0, lines: Line[] = []
class Line {
  binaryType = ''; readyState = 1; bufferedAmount = 0; said: Say[] = []
  onopen = () => {}; onmessage = (_: { data: string }) => {}; onclose = (_: { code: number }) => {}
  constructor() { lines.push(this) }
  send(raw: string) { const m: Say = JSON.parse(raw); this.said.push(m); if (m.t === 'ping') { pass(there); const now = server; pass(back); this.hear({ t: 'pong', at: m.at, now }) } }
  hear(m: Hear) { this.onmessage({ data: JSON.stringify(m) }) }
  close() { this.readyState = 3 }
}
/** Time goes by for both, or, while the phone sleeps, only for the server. */
const pass = (ms: number, asleep = false) => { server += ms; if (!asleep) phone += ms }
const run = (ms: number) => { const end = phone + ms; for (;;) { const [next] = [...ticks.values()].sort((a, b) => a.at - b.at); if (!next || next.at > end) break; pass(Math.max(0, next.at - phone)); next.at += next.every; next.f() } pass(Math.max(0, end - phone)) }
Object.assign(globalThis, { WebSocket: Line, window: { setTimeout: (f: () => void) => { later.push(f); return 0 }, setInterval: (f: () => void, every: number) => { ticks.set(++ids, { f, every, at: phone + every }); return ids } }, clearInterval: (id: number) => ticks.delete(id) })
performance.now = () => phone
const { Friends } = await import('../src/kart/friends'), shared = await import('../shared/duel')
afterAll(() => { Object.assign(globalThis, was); performance.now = was.now })
beforeEach(() => { phone = 500; server = 90_000; there = back = 20; ticks.clear(); lines = [] })

const ears = { room() {}, plan() {}, state() {}, gone() {}, end() {}, shaky() {}, shut(why: string) { gone.push(why) } }, gone: string[] = []
const hello: Say = { t: 'enter', room: 'ABCD', nick: 'a', kind: 0 }

test('after a sleep in which the clock of the phone stood still, the start is found again even over a slower road', () => {
  const f = new Friends('ws://x', hello, ears); lines[0].onopen(); run(5000)
  const go = server + 3000, off = () => Math.abs(f.local(go) - (phone + go - server))
  expect(off()).toBeLessThan(5)
  pass(8000, true); there = 70; back = 50
  expect(off()).toBeGreaterThan(7000)
  f.wake(); run(1500)
  expect(off()).toBeLessThan(15)
})

test('a line that breaks and stands again does not trust the clock from before either', () => {
  const f = new Friends('ws://x', hello, ears); lines[0].onopen(); run(4000)
  pass(20_000, true); there = back = 60; lines[0].onopen(); run(1500)
  const go = server + 1000
  expect(Math.abs(f.local(go) - (phone + 1000))).toBeLessThan(15)
})

test('a page loaded anew asks for its old place first, and comes in like anybody else when that is gone', () => {
  new Friends('ws://x', hello, ears, 'my-key'); lines[0].onopen()
  expect(lines[0].said[0]).toEqual({ t: 'back', key: 'my-key' })
  lines[0].hear({ t: 'no', why: 'closed' })
  expect(lines[0].said.at(-1)).toEqual(hello)
  expect(gone).toEqual([])
  lines[0].hear({ t: 'no', why: 'full' })
  expect(gone).toEqual(['full'])
})

test('a tab that was opened twice does not fight over the place, but a broken line is mended', () => {
  gone.length = 0
  const { MOVED } = shared; new Friends('ws://x', hello, ears); lines[0].onopen()
  lines[0].hear({ t: 'room', code: 'ABCD', you: 0, key: 'k', go: 0, ends: 0, list: [] })
  later.length = 0
  lines[0].onclose({ code: 1006 })
  expect([later.length, gone.length]).toEqual([1, 0])
  later.pop()!(); expect(lines).toHaveLength(2)
  later.length = 0
  lines[1].onclose({ code: MOVED })
  expect([later.length, gone.length]).toEqual([0, 1])
})
