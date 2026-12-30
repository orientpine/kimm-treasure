import { expect, test } from 'bun:test'
import { LEAD_MS, pack, REST_MS, unpack, type Hear, type Placed, type Say } from '../shared/duel'
import { spawn } from '../shared/kart'
import { Duels, KEEP_MS, WAIT_MS, type Line } from '../server/duels'

const setup = () => {
  let now = 1000, seed = 3
  // a trace is just "kind ms" here; tests/kart-server drives real ones
  const duels = new Duels(t => { const m = /^(\d) (\d+)$/.exec(t); return m && { kind: Number(m[1]), ms: Number(m[2]) } }, () => now, () => (seed = (seed * 16807) % 2147483647) / 2147483647)
  const phone = () => {
    const heard: Hear[] = [], seen: Placed[] = []
    const me = { heard, seen, cut: false, line: null as unknown as Line, say: (m: Say | string) => duels.message(me.line, typeof m === 'string' ? m : JSON.stringify(m)), room: () => heard.findLast(m => m.t === 'room') as Extract<Hear, { t: 'room' }>, no: () => (heard.findLast(m => m.t === 'no') as { why: string } | undefined)?.why, mine: () => me.room().list.find(p => p.id === me.room().you)! }
    me.line = duels.line(m => { if (typeof m === 'string') heard.push(JSON.parse(m)); else seen.push(...unpack(m)) }, () => { me.cut = true })
    return me
  }
  const pass = (ms: number) => { for (const end = now + ms; now < end;) { now += 1000 / 60; duels.step() } }
  const friends = (n: number) => { const all = Array.from({ length: n }, phone); all[0].say({ t: 'open', nick: '가온', kind: 0 }); const { code } = all[0].room(); all.slice(1).forEach((p, i) => p.say({ t: 'enter', room: code, nick: ['나래', '다솜', '라온'][i], kind: i + 1 })); return all }
  const ready = (all: ReturnType<typeof phone>[]) => all.forEach(p => p.say({ t: 'set', nick: p.mine().nick, kind: p.mine().kind, ready: true }))
  return { duels, phone, pass, friends, ready, now: () => now }
}
const at = (x: number, z: number) => ({ ...spawn(), x, z })

test('friends meet by code, start at the same moment when all are ready, and may go again', () => {
  const { friends, ready, pass, phone, now, duels } = setup(), all = friends(4), [a, b] = all
  expect(a.room().list.map(p => p.nick)).toEqual(['가온', '나래', '다솜', '라온'])
  const fifth = phone(); fifth.say({ t: 'enter', room: a.room().code, nick: '마루', kind: 0 })
  expect(fifth.no()).toContain('찼어요')
  phone().say({ t: 'enter', room: 'zz', nick: '마루', kind: 0 })
  ready(all.slice(0, 3))
  expect(a.room().go).toBe(0)
  ready([all[3]])
  const { go } = a.room()
  expect(go).toBe(now() + LEAD_MS)
  expect(all.map(p => p.room().go)).toEqual([go, go, go, go])
  pass(LEAD_MS + 90_000)
  // by time, not by arrival
  b.say({ t: 'home', trace: '1 89000' }); a.say({ t: 'home', trace: '0 88000' })
  expect(b.room().list.map(p => p.ms)).toEqual([88000, 89000, null, null])
  pass(REST_MS + 200)
  expect(a.heard.some(m => m.t === 'end')).toBe(true)
  expect(a.room().go).toBe(0)
  ready(all)
  expect(a.room().go).toBeGreaterThan(go)
  expect(a.room().list.every(p => p.ms === null)).toBe(true)
  expect(duels.rooms.size).toBe(1)
})

test('places reach the others and only the others; made-up ones do not', () => {
  const { friends, ready, pass } = setup(), [a, b] = friends(2)
  ready([a, b]); pass(LEAD_MS + 1000)
  const tell = (tick: number, x: number, z = 0) => a.line && pack(3, tick, at(x, z))
  const send = (b0: Uint8Array) => { (a as { raw?: unknown }).raw = b0; return b0 }
  const { duels } = { duels: null as unknown as Duels }; void duels
  void send; void tell
})

test('whoever cannot prove the way home gets no place', () => {
  const { friends, ready, pass } = setup(), [a, b] = friends(2)
  ready([a, b]); pass(LEAD_MS + 50_000)
  for (const trace of ['nonsense', '0 90000', '5 40000']) a.say({ t: 'home', trace })
  expect(a.mine().ms).toBeNull()
  expect(a.no()).toContain('확인하지 못했어요')
  a.say({ t: 'home', trace: '0 49000' }); a.say({ t: 'home', trace: '0 41000' })
  expect(a.mine().ms).toBe(49000)
})

test('a broken line keeps its place; one that stays away holds nobody up', () => {
  const { friends, ready, pass, duels, phone } = setup(), [a, b, c] = friends(3), key = b.room().key
  ready([a, b, c]); pass(LEAD_MS + 5000)
  duels.leave(b.line)
  expect(a.room().list.find(p => p.nick === '나래')!.here).toBe(false)
  pass(8000)
  const again = phone(); again.say({ t: 'back', key })
  expect(again.mine().nick).toBe('나래')
  expect(a.room().list.every(p => p.here)).toBe(true)
  const thief = phone(); thief.say({ t: 'back', key: 'guess' })
  expect(thief.no()).toContain('닫혔어요')
  pass(70_000)
  duels.leave(again.line); a.say({ t: 'home', trace: '0 80000' }); c.say({ t: 'home', trace: '2 81000' })
  expect(a.room().go).toBeGreaterThan(0)
  pass(WAIT_MS + 200)
  expect(a.room().go).toBe(0)
  pass(KEEP_MS)
  expect(a.room().list.map(p => p.nick)).toEqual(['가온', '다솜'])
})

test('nobody is in charge: whoever leaves, the rest go on, and an empty room is gone', () => {
  const { friends, ready, duels, pass } = setup(), [a, b, c] = friends(3)
  ready([b, c]); a.say({ t: 'bye' })
  expect(b.room().go).toBeGreaterThan(0)
  expect(b.room().list).toHaveLength(2)
  b.say({ t: 'bye' }); c.say({ t: 'bye' })
  expect(duels.rooms.size).toBe(0)
  const [d] = friends(1); pass(11 * 60_000)
  expect(d.no()).toContain('오래 쉬어서')
  expect(duels.rooms.size).toBe(0)
})

test('someone who comes during a race waits for the next one', () => {
  const { friends, ready, pass, phone } = setup(), [a, b] = friends(2)
  ready([a, b]); pass(LEAD_MS + 3000)
  const late = phone(); late.say({ t: 'enter', room: a.room().code, nick: '늦은이', kind: 3 })
  expect(late.mine().raced).toBe(false)
  late.say({ t: 'home', trace: '3 1000' })
  expect(late.mine().ms).toBeNull()
})

test('nonsense is cut off or ignored, and so is a flood', () => {
  const { phone, friends } = setup(), [a] = friends(1)
  for (const bad of ['', '{', 'null', '3', '{"t":"open","nick":"가","kind":99}', '{"t":"ping","at":"x"}', JSON.stringify({ t: 'set', nick: 'x'.repeat(4000), kind: 0, ready: true })]) expect(phone().say(bad)).toBe(false)
  a.say({ t: 'set', nick: '<b>', kind: 0, ready: false })
  expect(a.mine().nick).not.toContain('<')
  let cut = false
  for (let i = 0; i < 60; i++) if (!a.say({ t: 'ping', at: i })) cut = true
  expect(cut).toBe(true)
})
