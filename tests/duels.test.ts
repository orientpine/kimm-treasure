import { expect, test } from 'bun:test'
import { Arena, OUT } from '../shared/arena'
import { campus, inPoly } from '../shared/campus'
import { BEHIND, LEAD_MS, packInputs, packState, REST_MS, trackOf, unpackInputs, unpackState, type Hear, type Plan, type Say } from '../shared/duel'
import { IDLE, spawn, speedOf, step, type Input } from '../shared/kart'
import { feelOf } from '../shared/machines'
import { pilot } from '../shared/pilot'
import { Ways } from '../shared/way'
import { AWAIT_MS, Duels, EMPTY_MS, KEEP_MS, WAIT_MS, type Line } from '../server/duels'
import { FIT, passable, plan } from '../server/layout'

const chance = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const MS = 1000 / 60, short: Plan = (() => { const p = plan(chance(4)); return { ...p, blocks: [], stops: p.stops.slice(0, 1) } })()
const setup = (course = () => short) => {
  let now = 1000
  const told: { room: number; did: string; phone?: string; racing_s?: number }[] = [], duels = new Duels(course, () => now, chance(3), (room, did, more) => told.push({ room, did, ...more }))
  const phone = () => {
    const heard: Hear[] = [], states: ReturnType<typeof unpackState>[] = []
    const me = { heard, states, cut: false, line: null as unknown as Line, say: (m: Say | string | Uint8Array) => duels.message(me.line, typeof m === 'string' || m instanceof Uint8Array ? m : JSON.stringify(m)), last: <T extends Hear['t']>(t: T) => heard.findLast(m => m.t === t) as Extract<Hear, { t: T }>, room: () => me.last('room'), no: () => (heard.findLast(m => m.t === 'no') as { why: string } | undefined)?.why, mine: () => me.room().list.find(p => p.id === me.room().you)! }
    me.line = duels.line(m => { if (typeof m === 'string') heard.push(JSON.parse(m)); else states.push(unpackState(m)) }, () => { me.cut = true })
    return me
  }
  const pass = (ms: number, each?: () => void) => { for (const end = now + ms; now < end;) { now += MS; each?.(); duels.step() } }
  const friends = (n: number) => { const all = Array.from({ length: n }, phone); all[0].say({ t: 'open', nick: '가온', kind: 0 }); const { code } = all[0].room(); all.slice(1).forEach((p, i) => p.say({ t: 'enter', room: code, nick: ['나래', '다솜', '라온'][i], kind: i + 1 })); return all }
  type P = ReturnType<typeof phone>
  const ready = (all: P[]) => all.forEach(p => p.say({ t: 'set', nick: p.mine().nick, kind: p.mine().kind, ready: true }))
  /** Drives a phone's machine by computer, a tick ahead of the server's need. */
  const wheel = (p: P) => { const track = trackOf(p.last('plan').plan), f = feelOf(p.mine().kind), ways = new Ways(2, 1 / f.grass, f.ram, track); return () => { const s = p.states.at(-1), me = s?.list.find(r => r.id === p.room().you), tick = Math.floor((now - p.last('plan').go) / MS); if (tick > 0) p.say(packInputs(tick, [me ? pilot(ways, f, me.k, track) : { ...IDLE, gas: 1 }])) } }
  return { duels, phone, pass, friends, ready, wheel, told, now: () => now }
}

test('friends meet by code, all start on one word, and whoever is home first is first', () => {
  const { friends, ready, pass, phone, now, duels, wheel } = setup(), all = friends(4), [a, b] = all
  expect(a.room().list.map(p => p.nick)).toEqual(['가온', '나래', '다솜', '라온'])
  const fifth = phone(); fifth.say({ t: 'enter', room: a.room().code, nick: '마루', kind: 0 })
  expect(fifth.no()).toContain('찼어요')
  ready(all.slice(0, 3))
  expect(a.room().go).toBe(0)
  ready([all[3]])
  const { go } = a.room()
  expect(go).toBe(now() + LEAD_MS)
  expect(new Set(all.map(p => JSON.stringify(p.last('plan')))).size).toBe(1)
  expect(new Set(a.last('plan').riders.map(r => r.slot.join())).size).toBe(4)
  const drive = [wheel(a), wheel(b)]
  pass(LEAD_MS + 45_000, () => drive.forEach(d => d()))
  expect([a.mine().place, b.mine().place].sort()).toEqual([1, 2])
  expect(all[2].mine().place).toBe(0)
  pass(REST_MS)
  expect(a.last('end')).toBeDefined()
  expect(a.room().go).toBe(0)
  ready(all)
  expect(a.room().go).toBeGreaterThan(go)
  expect(a.room().list.every(p => p.place === 0)).toBe(true)
  expect(duels.rooms.size).toBe(1)
})

test('a phone only says what was pressed; late, early and strange words change nothing', () => {
  const { friends, ready, pass, phone } = setup(), [a, b] = friends(2)
  ready([a, b]); pass(LEAD_MS + 2000)
  const at = () => a.states.at(-1)!.list.find(r => r.id === a.room().you)!.k, still = at().x
  // for a tick long gone, and for one far ahead
  a.say(packInputs(3, [{ ...IDLE, gas: 1 }])); a.say(packInputs(2000, [{ ...IDLE, gas: 1 }])); pass(500)
  expect(at().x).toBeCloseTo(still, 3)
  for (const bad of [new Uint8Array(3), new Uint8Array(400), Uint8Array.from([0, 0, 99, 1]), Uint8Array.from([0, 0, 15, 3])]) expect(a.say(bad)).toBe(false)
  for (const bad of ['', '{', 'null', '3', '{"t":"open","nick":"가","kind":99}', '{"t":"ping","at":"x"}', JSON.stringify({ t: 'set', nick: 'x'.repeat(4000), kind: 0, ready: true })]) expect(phone().say(bad)).toBe(false)
  b.say({ t: 'set', nick: '<b>', kind: 5, ready: true })
  expect(b.mine()).toMatchObject({ nick: '나래', kind: 1 })
})

test('a broken line keeps its place and its machine; one that stays away holds nobody up', () => {
  const { friends, ready, pass, duels, phone, wheel } = setup(), [a, b, c] = friends(3), key = b.room().key
  ready([a, b, c]); pass(LEAD_MS + 3000)
  duels.leave(b.line)
  expect(a.room().list.find(p => p.nick === '나래')!.here).toBe(false)
  pass(5000)
  const again = phone(); again.say({ t: 'back', key })
  expect(again.last('plan').riders).toHaveLength(3)
  pass(200)
  expect(again.states.length).toBeGreaterThan(1)
  const thief = phone(); thief.say({ t: 'back', key: 'guess' })
  expect(thief.no()).toContain('닫혔어요')
  duels.leave(again.line)
  const drive = [wheel(a), wheel(c)]
  pass(45_000, () => drive.forEach(d => d()))
  expect(a.mine().place + c.mine().place).toBe(3)
  pass(WAIT_MS)
  expect(a.room().go).toBe(0)
  pass(KEEP_MS)
  expect(a.room().list.map(p => p.nick)).toEqual(['가온', '다솜'])
})

test('nobody is in charge: whoever leaves, the rest go on, and an empty room is gone', () => {
  const { friends, ready, duels, pass, phone } = setup(), [a, b, c] = friends(3)
  ready([b, c]); a.say({ t: 'bye' })
  expect(b.room().go).toBeGreaterThan(0)
  const late = phone(); late.say({ t: 'enter', room: b.room().code, nick: '늦은이', kind: 3 })
  expect(late.mine().raced).toBe(false)
  for (const p of [b, c, late]) p.say({ t: 'bye' })
  expect(duels.rooms.size).toBe(0)
  const [d] = friends(1); pass(11 * 60_000)
  expect(d.no()).toContain('오래 쉬어서')
  expect(duels.rooms.size).toBe(0)
  let cut = false
  const [e] = friends(1)
  // what piles up while a line stands still is taken all at once; a flood is not
  for (let i = 0; i < 120; i++) if (!e.say({ t: 'ping', at: i })) cut = true
  expect(cut).toBe(false)
  for (let i = 0; i < 120; i++) if (!e.say({ t: 'ping', at: i })) cut = true
  expect(cut).toBe(true)
})

test('what is told about a race is enough to drive it on without a difference anyone could see', () => {
  const rnd = chance(8), p = plan(rnd), one = new Arena(trackOf(p), p.blocks), press = (): Input => ({ steer: Math.round(rnd() * 30 - 15), gas: 1, drift: rnd() < 0.3, fire: rnd() < 0.2, back: false })
  for (let i = 0; i < 4; i++) one.add(i, i * 2, p.slots[i])
  const run = (a: Arena, ticks: number, list: Input[][]) => { for (let t = 0; t < ticks; t++) { a.riders.forEach((r, i) => { r.input = list[t][i] }); a.step() } }, list = Array.from({ length: 400 }, () => [press(), press(), press(), press()])
  run(one, 300, list)
  const told = unpackState(packState(one.tick, one.riders)), two = new Arena({ ...trackOf(p), laid: { ...trackOf(p).laid, gone: new Set(one.track.laid!.gone) } }, p.blocks)
  told.list.forEach((r, i) => { const q = two.add(r.id, i * 2, p.slots[i]); q.k = r.k; q.home = r.home }); two.tick = told.tick
  run(one, 40, list.slice(300)); run(two, 40, list.slice(300))
  for (const [i, r] of one.riders.entries()) expect(Math.hypot(r.k.x - two.riders[i].k.x, r.k.z - two.riders[i].k.z)).toBeLessThan(0.02)
  expect(unpackInputs(packInputs(70, list[0]))).toEqual({ from: 70, list: list[0] })
})

test('heavier gives way less, a burning booster hits harder, and nobody is pushed into a house', () => {
  const p = { ...short, blocks: [] }, meet = (kinds: [number, number], boost: number) => {
    const a = new Arena(trackOf(p), []), one = a.add(0, kinds[0], [58, -5]), two = a.add(1, kinds[1], [61.5, -3.6])
    const d = Math.hypot(3.5, 1.4); Object.assign(one.k, { vx: (3.5 / d) * 18, vz: (1.4 / d) * 18, a: -Math.atan2(1.4, 3.5), boost }); two.k.a = one.k.a
    for (let i = 0; i < 25; i++) a.step()
    return { one: speedOf(one.k), two: speedOf(two.k) }
  }
  expect(meet([4, 1], 0).two).toBeGreaterThan(meet([1, 4], 0).two)
  expect(meet([2, 2], 1).two).toBeGreaterThan(meet([2, 2], 0).two)
  const rnd = chance(21)
  for (let n = 0; n < 6; n++) {
    const q = plan(rnd), a = new Arena(trackOf(q), q.blocks)
    for (let i = 0; i < 4; i++) a.add(i, Math.floor(rnd() * 8), q.slots[i])
    for (let t = 0; t < 60 * 40; t++) {
      if (t % 20 === 0) for (const r of a.riders) r.input = { steer: Math.round(rnd() * 30 - 15), gas: rnd() < 0.9 ? 1 : -1, drift: rnd() < 0.2, fire: rnd() < 0.3, back: false }
      a.step()
      if (t % 10 === 0) for (const r of a.riders) if (campus.buildings.some(b => inPoly(r.k.x, r.k.z, b.poly)) || !inPoly(r.k.x, r.k.z, campus.bound)) throw new Error(`${r.k.x}, ${r.k.z}`)
    }
  }
})

test('made-up courses always leave a way through, without pushing anything', () => {
  const rnd = chance(99)
  let fences = 0
  for (let n = 0; n < 60; n++) {
    const p = plan(rnd), { laid } = trackOf(p)
    laid.gone.clear()
    fences += p.blocks.filter(b => b.kind === 'fence').length
    expect(p.stops.length).toBeGreaterThanOrEqual(4)
    // the whole course at once, with all that was laid, for the widest machine and a bit
    const ways = new Ways(1, 2, false, { ...trackOf(p), laid })
    for (const [i] of p.stops.entries()) { const [x, z] = i ? p.stops[i - 1].at : p.slots[0]; if (!(ways.next(x, z, i) < 2000)) throw new Error(`course ${n}, stop ${i}`) }
    for (const b of p.blocks) for (const s of [...p.stops.map(s => s.at), p.start.at]) expect(Math.hypot(b.x - s[0], b.z - s[1])).toBeGreaterThan(12)
  }
  expect(fences).toBeGreaterThan(60)
  expect(passable([60, -4], [66, -7], trackOf(short).laid)).toBe(true)
  expect(FIT).toBeGreaterThan(1)
  void BEHIND; void spawn; void step
}, 60_000)

test('whoever leaves in the middle takes the machine along: it stops, comes home for nobody, and its number is not given away', () => {
  const { friends, ready, pass, wheel, phone } = setup(), [a, b, c] = friends(3), gone = b.room().you
  ready([a, b, c])
  const drive = [wheel(a), wheel(b), wheel(c)]
  pass(LEAD_MS + 3000, () => drive.forEach(d => d()))
  const at = () => a.states.at(-1)!.list.find(r => r.id === gone)!
  expect(speedOf(at().k)).toBeGreaterThan(8)
  b.say({ t: 'bye' })
  pass(3500, () => { drive[0](); drive[2]() })
  expect(at().home).toBe(OUT)
  expect(speedOf(at().k)).toBeLessThan(1.5)
  const late = phone(); late.say({ t: 'enter', room: a.room().code, nick: '늦은이', kind: 3 })
  expect(late.room().you).not.toBe(gone)
  expect(a.last('plan').riders.map(r => r.id)).not.toContain(late.room().you)
  expect(a.room().ends).toBe(0)
})

test('two never share a place, also when the first one home has left already', () => {
  const { friends, ready, pass, wheel } = setup(), [a, b, c] = friends(3), all = [a, b, c]
  ready(all)
  const drive = all.map(wheel), here = new Set(all), places: number[] = []
  pass(LEAD_MS + 50_000, () => all.forEach((p, i) => { if (!here.has(p)) return; if (p.mine().place) { places.push(p.mine().place); here.delete(p); if (here.size) p.say({ t: 'bye' }) } else drive[i]() }))
  expect(places).toEqual([1, 2, 3])
})

test('a room whose only friend is in another app, sending the link, is still there', () => {
  const { friends, pass, duels, phone } = setup(), [a] = friends(1), { key, code } = a.room()
  duels.leave(a.line); pass(EMPTY_MS - 2000)
  const guest = phone(); guest.say({ t: 'enter', room: code, nick: '나래', kind: 1 })
  expect(guest.no()).toBeUndefined()
  const again = phone(); again.say({ t: 'back', key })
  expect(again.room().list.map(p => p.nick)).toContain('가온')
})

test('a phone that was away when the race ended is told that nobody races any more', () => {
  const { friends, ready, pass, duels, phone, wheel } = setup(), [a, b] = friends(2), key = b.room().key
  ready([a, b])
  const drive = wheel(a)
  pass(LEAD_MS + 2000, drive); duels.leave(b.line); pass(45_000, drive); pass(WAIT_MS)
  expect(a.room().go).toBe(0)
  const again = phone(); again.say({ t: 'back', key })
  // the room's word alone has to be enough: without a plan and with nobody racing the phone goes back to the menu
  if (again.no()) expect(again.no()).toContain('닫혔어요')
  else { expect(again.room().go).toBe(0); expect(again.last('plan')).toBeUndefined() }
})

test('rooms that were opened and left do not keep anybody from opening one; rooms in use are never taken', () => {
  const { phone, duels, pass } = setup(), open = () => { const p = phone(); p.say({ t: 'open', nick: '가온', kind: 0 }); return p }
  const kept = open()
  for (let i = 0; i < 60; i++) { duels.leave(open().line); pass(50) }
  expect(open().room().list).toHaveLength(1)
  expect(duels.rooms.has(kept.room().code)).toBe(true)
  const all = Array.from({ length: 60 }, open)
  expect(all.at(-1)!.no()).toContain('다 찼어요')
})

test('whoever was ready and looks into another app is still counted when back, and nobody has to press again', () => {
  const { friends, duels, phone } = setup(), [a, b] = friends(2), key = a.room().key
  a.say({ t: 'set', nick: '가온', kind: 0, ready: true }); duels.leave(a.line)
  b.say({ t: 'set', nick: '나래', kind: 1, ready: true })
  expect(b.room().go).toBe(0)
  const again = phone(); again.say({ t: 'back', key })
  expect(again.room().go).toBeGreaterThan(0)
  expect(again.last('plan')).toBeDefined()
})

test('a machine picked while the line was down is the one raced with, and taking back being ready holds', () => {
  const { friends, duels, phone } = setup(), [a, b] = friends(2), key = a.room().key
  a.say({ t: 'set', nick: '가온', kind: 0, ready: true }); duels.leave(a.line)
  b.say({ t: 'set', nick: '나래', kind: 1, ready: true })
  const again = phone(); again.say({ t: 'back', key, set: { t: 'set', nick: '가온', kind: 5, ready: false } })
  expect([again.room().go, again.mine().kind, again.mine().ready]).toEqual([0, 5, false])
  again.say({ t: 'set', nick: '가온', kind: 5, ready: true })
  expect(again.last('plan')!.riders.find(r => r.id === again.room().you)!.kind).toBe(5)
})

test('a race whose friends are all cut off for a moment is not cleared away for a new room', () => {
  const { friends, ready, duels, phone, pass } = setup(), pair = friends(2), code = pair[0].room().code
  ready(pair); pass(LEAD_MS + 1000)
  for (const p of pair) duels.leave(p.line)
  for (let i = 0; i < 60; i++) { const p = phone(); p.say({ t: 'open', nick: '가온', kind: 0 }); duels.leave(p.line) }
  expect(duels.rooms.has(code)).toBe(true)
})

test('the journal says how far friends came and where a line broke, but neither who they are nor how to get in', () => {
  const { friends, ready, pass, phone, duels, told } = setup(), [a, b] = friends(2), { code, key } = a.room()
  a.line.phone = '아이폰 카톡'
  ready([a, b]); pass(LEAD_MS + 5000)
  duels.leave(a.line); pass(3000)
  const again = phone(); again.say({ t: 'back', key }); pass(1000)
  again.say({ t: 'bye' }); duels.leave(b.line); pass(WAIT_MS + 1000)
  expect(told.map(e => e.did)).toEqual(['만듦', '들어옴', '출발', '끊김', '돌아옴', '스스로 나감', '끊김', '판 끝'])
  expect(told[3]).toMatchObject({ room: 1, phone: '아이폰 카톡', racing_s: 5, home: false })
  expect(told[4]).toMatchObject({ away_s: 3, racing_s: 8 })
  expect(told.at(-1)).toMatchObject({ home: 0, not_home: 0 })
  const all = JSON.stringify(told)
  for (const secret of [code, key, '가온', '나래']) expect(all).not.toContain(secret)
})

test('a name typed at the last moment is known to everybody before the course is', () => {
  const { friends } = setup(), [a, b] = friends(2)
  a.say({ t: 'set', nick: '가온', kind: 0, ready: true })
  b.say({ t: 'set', nick: '늦은이름', kind: 1, ready: true })
  const at = a.heard.findIndex(m => m.t === 'plan'), before = a.heard.slice(0, at).findLast(m => m.t === 'room')
  expect(at).toBeGreaterThan(0)
  expect(before).toMatchObject({ list: [{ nick: '가온' }, { nick: '늦은이름', raced: true }] })
})

test('a friend who looks into another app is waited for a moment, does not hold the others up for long, and finds the place still there', () => {
  const { friends, ready, pass, phone, duels } = setup(), [a, b, c] = friends(3), key = c.room().key
  ready([a, b]); duels.leave(c.line)
  expect(a.room().go).toBe(0)
  pass(AWAIT_MS - 1000)
  expect(a.room().go).toBe(0)
  pass(2000)
  expect(a.room().go).toBeGreaterThan(0)
  expect(a.last('plan')!.riders).toHaveLength(2)
  // back after a minute, long after the others have set off: still one of the room
  pass(40_000)
  const again = phone(); again.say({ t: 'back', key })
  expect(again.room().list.map(p => [p.nick, p.here, p.raced])).toEqual([['가온', true, true], ['나래', true, true], ['다솜', true, false]])
})

test('whoever comes back in time starts with the others, and two of one name are told apart', () => {
  const { friends, ready, pass, phone, duels } = setup(), [a, b, c] = friends(3), key = c.room().key
  ready([a, b]); duels.leave(c.line); pass(5000)
  const again = phone(); again.say({ t: 'back', key, set: { t: 'set', nick: '다솜', kind: 2, ready: true } })
  expect(again.last('plan')!.riders).toHaveLength(3)
  const other = setup(), [d, e, f] = other.friends(3), say = (p: typeof d, nick: string) => p.say({ t: 'set', nick, kind: 0, ready: false })
  say(d, '하나3'); say(e, '하나'); say(f, '하나')
  expect(new Set(d.room().list.map(p => p.nick)).size).toBe(3)
})
