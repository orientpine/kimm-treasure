import { expect, test } from 'bun:test'
import { FEEL, IDLE, spawn, step, TICK } from '../shared/kart'
import { pilot } from '../shared/pilot'
import { Race, type Happening } from '../shared/race'
import { drive } from '../shared/rival'
import { tracks } from '../shared/tracks'
import { pack, unpack, type Hear } from '../shared/wire'
import { GATHER_MS, KEEP_MS, LIGHTS_MS, Rooms } from '../server/rooms'

const setup = () => {
  let now = 1000, n = 0
  const rooms = new Rooms(() => now, () => ((n = (n * 16807 + 11) % 2147483647) / 2147483647))
  const player = (nick: string, course = 'campus') => {
    const heard: Hear[] = [], bytes: Uint8Array[] = [], me = { heard, bytes, closed: false, seat: rooms.seat(m => { if (typeof m === 'string') heard.push(JSON.parse(m)); else bytes.push(m) }, () => { me.closed = true }) }
    rooms.message(me.seat, JSON.stringify({ t: 'join', course, nick, kind: 1 }))
    return me
  }
  const skip = (ms: number) => { for (const end = now + ms; now < end; ) { now += 1000 / 60; rooms.step() } }
  return { rooms, player, skip, time: () => now }
}
const started = (p: { heard: Hear[] }) => p.heard.find(m => m.t === 'start') as Extract<Hear, { t: 'start' }>

test('people who come together share one race and computers fill the other places', () => {
  const { player, skip, rooms } = setup(), a = player('하나'), b = player('둘째')
  skip(GATHER_MS + 50)
  const s = started(a), q = started(b)
  expect(s.list).toHaveLength(8)
  expect(s.list.filter(e => e.human).map(e => e.nick)).toEqual(['하나', '둘째'])
  expect(q.seed).toBe(s.seed)
  expect(s.you).not.toBe(q.you)
  expect(new Set(s.list.map(e => e.slot)).size).toBe(8)
  const late = player('늦은이')
  skip(GATHER_MS + 50)
  expect(started(late).list.filter(e => e.human)).toHaveLength(1)
  expect(rooms.rooms).toHaveLength(2)
})

test('eight people start at once without waiting', () => {
  const { player, skip } = setup(), all = Array.from({ length: 8 }, (_, i) => player(`사람${i}`))
  skip(40)
  expect(all.every(p => started(p))).toBe(true)
})

test('a race goes on to the end for whoever stays, and a computer takes over for whoever left', () => {
  const { player, skip, rooms, time } = setup(), a = player('남는이'), b = player('떠난이')
  skip(GATHER_MS + 50)
  const s = started(a), race = new Race(tracks[0], 5, false), k = race.join(s.you, '남는이', 1, 7).k
  skip(LIGHTS_MS + 200)
  rooms.leave(b.seat)
  expect(a.heard.some(m => m.t === 'left')).toBe(false)
  skip(KEEP_MS + 100)
  expect(a.heard.some(m => m.t === 'left')).toBe(true)
  for (let i = 0; i < 60 * 140 && !a.closed; i++) {
    if (k.lap < tracks[0].laps) { step(tracks[0], FEEL, k, pilot(tracks[0], FEEL, k, { line: 0, skill: 1 })); if (i % 3 === 0) rooms.message(a.seat, pack(s.you, rooms.rooms[0].race!.tick, k, IDLE)) }
    else if (!a.heard.some(m => m.t === 'end')) rooms.message(a.seat, JSON.stringify({ t: 'did', list: [{ t: 'done', who: s.you, tick: rooms.rooms[0].race!.tick }] }))
    skip(1000 / 60)
  }
  expect(a.heard.at(-1)).toEqual({ t: 'end' })
  expect(rooms.rooms).toHaveLength(0)
  expect(time()).toBeGreaterThan(60_000)
})

test('nobody can speak for another player', () => {
  const { player, skip, rooms } = setup(), a = player('정직이'), b = player('거짓이')
  skip(GATHER_MS + LIGHTS_MS + 500)
  const before = a.heard.length, forged: Happening = { t: 'done', who: started(a).you, tick: 10 }
  rooms.message(b.seat, JSON.stringify({ t: 'did', list: [forged] }))
  expect(a.heard).toHaveLength(before)
  expect(rooms.rooms[0].race!.find(started(a).you)!.done).toBe(0)
})

test('a kart survives the trip over the wire closely enough to be carried forward', () => {
  const t = tracks[0], k = spawn(t, 3)
  for (let i = 0; i < 900; i++) step(t, FEEL, k, pilot(t, FEEL, k, { line: 1, skill: 1 }))
  const input = pilot(t, FEEL, k, { line: 1, skill: 1 }), [p] = unpack(pack(3, 900, k, input))
  expect(p).toMatchObject({ id: 3, tick: 900, input: { ...input, use: false } })
  for (let i = 0; i < 12; i++) { step(t, FEEL, k, input); step(t, FEEL, p.k, input) }
  expect(Math.hypot(p.k.x - k.x, p.k.z - k.z)).toBeLessThan(0.1)
  expect(900 * TICK).toBe(15)
})

test('a phone whose line breaks for a moment gets its own place back and hears what it missed', () => {
  const { player, skip, rooms } = setup(), a = player('한결이'), b = player('끊긴이')
  skip(GATHER_MS + LIGHTS_MS + 1000)
  const { you, key } = started(b)
  rooms.leave(b.seat)
  skip(1500)
  const owner = rooms.rooms[0].race!.find(started(a).you)!.k, boxes = rooms.rooms[0].race!.boxes, near = boxes.findIndex(o => Math.hypot(o.x - owner.x, o.z - owner.z) < 150)
  rooms.message(a.seat, JSON.stringify({ t: 'did', list: [{ t: 'took', who: started(a).you, box: near }] }))
  rooms.message(a.seat, JSON.stringify({ t: 'did', list: [{ t: 'used', who: started(a).you, item: 'shield', prey: -1 }] }))
  const heard: Hear[] = [], again = rooms.seat(m => { if (typeof m === 'string') heard.push(JSON.parse(m)) }, () => {})
  expect(rooms.message(again, JSON.stringify({ t: 'back', key, why: '1006' }))).toBe(true)
  expect(heard[0]).toEqual({ t: 'back' })
  expect(heard.some(m => m.t === 'did' && m.list.some(e => e.t === 'used'))).toBe(true)
  const k = { ...rooms.rooms[0].race!.find(you)!.k }
  k.x += 1
  rooms.message(again, pack(you, rooms.rooms[0].race!.tick, k, IDLE))
  expect(rooms.rooms[0].race!.find(you)!.k.x).toBeCloseTo(k.x, 1)
  // the old line's late goodbye must not throw the player out again
  rooms.leave(b.seat)
  skip(KEEP_MS + 500)
  expect(a.heard.some(m => m.t === 'left')).toBe(false)
  const thief = rooms.seat(() => {}, () => {})
  expect(rooms.message(thief, JSON.stringify({ t: 'back', key: 'guess', why: '' }))).toBe(false)
})

test('nonsense from a phone neither stops the server nor reaches the others', () => {
  const { player, skip, rooms } = setup(), a = player('착한이'), b = player('나쁜이')
  skip(GATHER_MS + LIGHTS_MS + 2000)
  const me = started(b).you, race = rooms.rooms[0].race!, k = race.find(me)!.k, before = a.heard.length
  const trap = { id: me * 1000 + 1, kind: 'cone', by: me, x: k.x, y: k.y, z: k.z, at: k.at, off: 0, born: race.tick }
  const bad = [{ ...trap, at: 1e9 }, { ...trap, at: -1 }, { ...trap, at: 0.5 }, { ...trap, x: 1e300 }, { ...trap, z: null }, { ...trap, born: 'soon' }, { ...trap, born: race.tick + 5000 }, { ...trap, kind: 'bomb' }, { ...trap, id: 7 }, null, 5]
  for (const t of bad) expect(rooms.message(b.seat, JSON.stringify({ t: 'did', list: [{ t: 'laid', trap: t }] }))).toBe(true)
  for (const e of [null, 3, { t: 'used', who: me, item: 'constructor' }, { t: 'took', who: me, box: 999 }, { t: 'hit', who: me, trap: -1, by: 'x' }]) rooms.message(b.seat, JSON.stringify({ t: 'did', list: [e] }))
  const trick = { toString: 1, valueOf: 1 }
  for (const e of [{ t: 'used', who: me, item: trick }, { t: 'done', who: me, tick: trick }, { t: 'took', who: me, box: trick }, { t: 'hit', who: me, trap: trick, by: trick }, { t: 'laid', trap: { ...trap, born: trick, at: trick, x: trick } }]) rooms.message(b.seat, JSON.stringify({ t: 'did', list: [e] }))
  for (const m of [{ t: 'join', nick: '아무개', course: trick, kind: 0 }, { t: 'join', nick: '옛화면', course: 'short', kind: 0 }, { t: 'join', nick: trick, course: 'campus', kind: trick }, { t: 'back', key: trick, why: 'x' }, { t: 'back', key: 'x', why: trick }, { t: 'ping', at: trick }]) expect(rooms.message(rooms.seat(() => {}, () => {}), JSON.stringify(m))).toBe(false)
  for (const raw of ['null', '3', '"x"', '{']) expect(rooms.message(rooms.seat(() => {}, () => {}), raw)).toBe(false)
  skip(1000)
  expect(a.heard).toHaveLength(before)
  for (let i = 0; i < 40; i++) rooms.message(b.seat, JSON.stringify({ t: 'did', list: [{ t: 'laid', trap: { ...trap, kind: 'dirt', id: me * 1000 + i, born: race.tick } }] }))
  expect(race.traps.filter(t => t.by === me).length).toBeLessThanOrEqual(12)
  skip(500)
})

test('nobody finishes without driving, and a lost word of finishing does not keep the others waiting', () => {
  const { player, skip, rooms } = setup(), a = player('성급이')
  skip(GATHER_MS + LIGHTS_MS + 1000)
  const { you } = started(a), race = rooms.rooms[0].race!, t = tracks[0]
  rooms.message(a.seat, JSON.stringify({ t: 'did', list: [{ t: 'done', who: you, tick: race.tick }] }))
  expect(race.find(you)!.done).toBe(0)
  const k = spawn(t, 0)
  const home = t.legs[t.laps].ways[0].from + 5
  Object.assign(k, { lap: t.laps, at: home, x: t.line[home].x, z: t.line[home].z, y: t.line[home].y })
  // one forged packet does not carry anyone to the end
  rooms.message(a.seat, pack(you, race.tick, k, IDLE))
  skip(200)
  expect(race.find(you)!.done).toBe(0)
  // later on the same word is believable
  skip((t.length / 38) * 1000 - (race.tick / 60) * 1000)
  rooms.message(a.seat, pack(you, race.tick, k, IDLE))
  skip(200)
  expect(race.find(you)!.done).toBeGreaterThan(0)
})

test('a phone whose news was stuck for seconds and then came all at once is believed again', () => {
  const { player, skip, rooms } = setup(), a = player('느린이')
  skip(GATHER_MS + LIGHTS_MS + 50)
  const { you, seed, list } = started(a), race = rooms.rooms[0].race!, t = tracks[0], own = new Race(t, seed, false), k = own.join(you, '느린이', 1, list.find(e => e.id === you)!.slot).k
  let stuck: Uint8Array[] = [], tick = race.tick
  const drive = (ticks: number, hold: boolean) => { for (let n = 0; n < ticks; n++) { const input = pilot(t, FEEL, k, { line: 1, skill: 1 }); k.boost = 1; step(t, FEEL, k, input); tick++; skip(1000 / 60); if (n % 3 === 0) { const p = pack(you, tick, k, input); if (hold) stuck.push(p); else rooms.message(a.seat, p) } } }
  drive(600, false)
  drive(280, true)
  // the line may carry ninety messages a second, so what waited arrives in two gulps
  for (const p of stuck.splice(0, 60)) expect(rooms.message(a.seat, p)).toBe(true)
  drive(60, true)
  for (const p of stuck.splice(0, 80)) expect(rooms.message(a.seat, p)).toBe(true)
  drive(90, false)
  expect(Math.abs(race.find(you)!.k.gone - k.gone)).toBeLessThan(5)
})

test('when a phone goes quiet the others see its kart where the server has it', () => {
  const { player, skip, rooms } = setup(), a = player('보는이'), b = player('조용이')
  skip(GATHER_MS + LIGHTS_MS + 50)
  const { you } = started(b), race = rooms.rooms[0].race!
  rooms.message(b.seat, pack(you, race.tick, race.find(you)!.k, IDLE))
  skip(4000)
  const seen = unpack(a.bytes.at(-1)!).find(p => p.id === you)!, at = race.find(you)!.k
  expect(Math.hypot(seen.k.x - at.x, seen.k.z - at.z)).toBeLessThan(3)
})

test('an item can only be used after a box was taken nearby', () => {
  const { player, skip, rooms } = setup(), a = player('요술이'), b = player('구경이')
  skip(GATHER_MS + LIGHTS_MS + 50)
  const { you } = started(a), race = rooms.rooms[0].race!, heard = () => b.heard.flatMap(m => (m.t === 'did' ? m.list : [])).filter(e => e.t === 'used' && e.who === you).length
  const say = (e: object) => rooms.message(a.seat, JSON.stringify({ t: 'did', list: [e] })), use = { t: 'used', who: you, item: 'magnet', prey: -1 }, k = race.find(you)!.k
  const far = race.boxes.findIndex(o => Math.hypot(o.x - k.x, o.z - k.z) > 200), near = race.boxes.reduce((n, o, i) => (Math.hypot(o.x - k.x, o.z - k.z) < Math.hypot(race.boxes[n].x - k.x, race.boxes[n].z - k.z) ? i : n), 0)
  say(use); say({ t: 'took', who: you, box: far }); say(use)
  expect(heard()).toBe(0)
  say({ t: 'took', who: you, box: near }); say(use); say(use)
  expect(heard()).toBe(1)
})

test('a finish counts once, whether the server or the phone says it first', () => {
  const t = tracks[0], mine = () => { const race = new Race(t, 1, false), me = race.join(0, '나', 0, 0); return { race, me } }
  const at0 = t.legs[t.laps].ways[0].from + 5, home = { at: at0, x: t.line[at0].x, y: t.line[at0].y, z: t.line[at0].z }
  const early = mine()
  early.race.told({ t: 'done', who: 0, tick: 4000 })
  expect(early.me.done).toBe(4000)
  Object.assign(early.me.k, home)
  expect(early.race.advance().filter(e => e.t === 'done')).toHaveLength(0)
  const late = mine()
  Object.assign(late.me.k, home)
  expect(late.race.advance().filter(e => e.t === 'done')).toHaveLength(1)
  const at = late.me.done
  late.race.told({ t: 'done', who: 0, tick: 4000 })
  expect(late.me.done).toBe(at)
})

test('computer rivals run close without driving through each other', () => {
  for (const t of tracks) {
    const race = new Race(t, 3), long = 1.1, wide = 0.7
    for (let i = 0; i < 8; i++) race.join(i, String(i), i % 4, i)
    let deep = 0
    for (let n = 0; n < 60 * 60; n++) {
      for (const r of race.racers) drive(race, r, () => false)
      race.advance()
      for (const [i, p] of race.racers.entries()) for (const q of race.racers.slice(i + 1)) {
        const a = p.k, b = q.k, axes = [a, b].flatMap(k => [[Math.cos(k.a), -Math.sin(k.a)], [Math.sin(k.a), Math.cos(k.a)]])
        const half = (k: typeof a, x: number, z: number) => long * Math.abs(Math.cos(k.a) * x - Math.sin(k.a) * z) + wide * Math.abs(Math.sin(k.a) * x + Math.cos(k.a) * z)
        if (Math.abs(a.y - b.y) < 1.2 && axes.every(([x, z]) => half(a, x, z) + half(b, x, z) - Math.abs((b.x - a.x) * x + (b.z - a.z) * z) > 0.25)) deep++
      }
    }
    expect(deep).toBe(0)
  }
})

test('a trap costs the item it comes from, once', () => {
  const { player, skip, rooms } = setup(), a = player('콘놓는이')
  skip(GATHER_MS + LIGHTS_MS + 50)
  const { you } = started(a), race = rooms.rooms[0].race!, k = race.find(you)!.k, traps = () => race.traps.filter(t => t.by === you).length
  const near = race.boxes.reduce((n, o, i) => (Math.hypot(o.x - k.x, o.z - k.z) < Math.hypot(race.boxes[n].x - k.x, race.boxes[n].z - k.z) ? i : n), 0)
  const lay = (n: number) => rooms.message(a.seat, JSON.stringify({ t: 'did', list: [{ t: 'laid', trap: { id: you * 1000 + n, kind: 'dirt', by: you, x: k.x, y: k.y, z: k.z, at: k.at, off: 0, born: race.tick } }, { t: 'used', who: you, item: 'dirt', prey: -1 }] })), take = () => rooms.message(a.seat, JSON.stringify({ t: 'did', list: [{ t: 'took', who: you, box: near }] }))
  lay(1)
  expect(traps()).toBe(0)
  take(); take(); lay(2); lay(3); lay(4)
  expect(traps()).toBe(2)
})
