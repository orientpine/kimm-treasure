import { TICK } from '../shared/kart'
import { Race, type Happening } from '../shared/race'
import { drive, RIVALS } from '../shared/rival'
import { cleanNick } from '../shared/rules'
import { track, type Track } from '../shared/tracks'
import { pack, SIZE, unpack, type Entry, type Hear, type Say } from '../shared/wire'

export const SEATS = 8
/** How long the first one in waits for others, and the countdown everyone sees. */
export const GATHER_MS = 7000, LIGHTS_MS = 3400
const MAX_ROOMS = 60, MAX_RACE_MS = 5 * 60_000, AFTER_FIRST_MS = 45_000, SEND_EVERY = 3
const MS = TICK * 1000

export type Seat = { send: (m: string | Uint8Array) => void; close: () => void; room: Room | null; id: number; nick: string; kind: number; last: Uint8Array | null; heard: number; window: number }

export class Room {
  race: Race | null = null
  seats: Seat[] = []
  go = 0
  private firstDone = 0
  private entries: Entry[] = []
  constructor(readonly course: Track, readonly closes: number) {}

  tell(m: Hear, but?: Seat) { const s = JSON.stringify(m); for (const q of this.seats) if (q !== but) q.send(s) }

  start(now: number, seed: number) {
    this.go = now + LIGHTS_MS
    const names = RIVALS.map((n, i) => [n, (seed * (i + 3) * 7919) % 104729] as const).sort((a, b) => a[1] - b[1]).map(v => v[0]).filter(n => !this.seats.some(s => s.nick === n))
    this.seats.forEach((s, i) => { s.id = i })
    // people start behind the computer karts, in the order they came
    const bots = SEATS - this.seats.length
    this.entries = [...this.seats.map((s, i): Entry => ({ id: s.id, nick: s.nick, kind: s.kind, slot: bots + i, human: true })), ...Array.from({ length: bots }, (_, i): Entry => ({ id: this.seats.length + i, nick: names[i], kind: (seed + i) % 4, slot: i, human: false }))]
    this.race = new Race(this.course, seed, true, id => !this.seats.some(s => s.id === id))
    for (const e of this.entries) this.race.join(e.id, e.nick, e.kind, e.slot)
    for (const s of this.seats) s.send(JSON.stringify({ t: 'start', you: s.id, seed, go: this.go, now, list: this.entries } satisfies Hear))
  }

  /** False once this race is over and can be forgotten. */
  step(now: number) {
    const race = this.race!, human = (id: number) => this.seats.some(s => s.id === id)
    if (!this.seats.length) return false
    const due = Math.floor((now - this.go) / MS)
    // a stalled machine must not try to catch up for ever
    for (let n = 0; race.tick < due && n < 240; n++) {
      for (const r of race.racers) if (!human(r.id)) drive(race, r, human)
      const did = race.advance().filter(e => e.t !== 'got')
      if (did.length) this.tell({ t: 'did', list: did })
      if (race.tick % SEND_EVERY === 0) {
        const all = race.racers.map(r => this.seats.find(s => s.id === r.id)?.last ?? pack(r.id, race.tick, r.k, r.input)), b = new Uint8Array(all.length * SIZE)
        all.forEach((p, i) => b.set(p, i * SIZE))
        for (const s of this.seats) s.send(b)
      }
    }
    const people = race.racers.filter(r => human(r.id))
    if (!this.firstDone && people.some(r => r.done)) this.firstDone = now
    if (people.every(r => r.done) || (this.firstDone && now - this.firstDone > AFTER_FIRST_MS) || now - this.go > MAX_RACE_MS) { this.tell({ t: 'end' }); for (const s of [...this.seats]) { s.room = null; s.close() } this.seats = []; return false }
    return true
  }

  hear(s: Seat, list: Happening[]) {
    const race = this.race
    if (!race) return
    const fair = list.filter(e => e && (e.t === 'laid' ? e.trap?.by === s.id : e.who === s.id)).slice(0, 12)
    for (const e of fair) {
      // nobody covers the course faster than a kart that boosts all the way
      if (e.t === 'done') e.tick = Math.max(race.tick - 90, Math.min(race.tick, Number(e.tick) || race.tick))
      race.told(e)
    }
    if (fair.length) this.tell({ t: 'did', list: fair }, s)
  }
}

/** Finds people to race with and keeps every race going. */
export class Rooms {
  rooms: Room[] = []
  constructor(private now: () => number = () => performance.now(), private luck: () => number = Math.random) {}

  seat(send: Seat['send'], close: Seat['close']): Seat { return { send, close, room: null, id: -1, nick: '', kind: 0, last: null, heard: 0, window: 0 } }

  /** False when the sender should be let go. */
  message(s: Seat, raw: string | Uint8Array) {
    const now = this.now()
    if (now - s.window > 1000) { s.window = now; s.heard = 0 }
    if (++s.heard > 90) return false
    if (typeof raw !== 'string') {
      if (raw.byteLength !== SIZE || !s.room?.race) return true
      const [p] = unpack(raw)
      p.id = s.id; raw = Uint8Array.from(raw); raw[0] = s.id
      s.last = raw
      s.room.race.put(s.id, p.k, p.input, p.tick)
      return true
    }
    let m: Say
    try { m = JSON.parse(raw) } catch { return false }
    if (m.t === 'ping') s.send(JSON.stringify({ t: 'pong', at: Number(m.at), now } satisfies Hear))
    else if (m.t === 'did' && Array.isArray(m.list)) s.room?.hear(s, m.list)
    else if (m.t === 'join' && !s.room) return this.join(s, m)
    return true
  }

  private join(s: Seat, m: Extract<Say, { t: 'join' }>) {
    const name = cleanNick(m.nick), course = track(String(m.course)), now = this.now()
    let room = this.rooms.find(r => !r.race && r.course === course && r.seats.length < SEATS)
    if (!room) { if (this.rooms.length >= MAX_ROOMS) return false; this.rooms.push(room = new Room(course, now + GATHER_MS)) }
    s.nick = name.ok ? name.nick : `손님${100 + Math.floor(this.luck() * 900)}`
    while (room.seats.some(o => o.nick === s.nick)) s.nick = `${s.nick.slice(0, 8)}${2 + Math.floor(this.luck() * 97)}`
    s.kind = Math.abs(Math.trunc(Number(m.kind) || 0)) % 4; s.room = room
    room.seats.push(s)
    room.tell({ t: 'lobby', people: room.seats.length, left: room.closes - now })
    return true
  }

  leave(s: Seat) {
    const r = s.room
    s.room = null
    if (!r) return
    r.seats = r.seats.filter(o => o !== s)
    if (r.race) r.tell({ t: 'left', id: s.id })
    else r.tell({ t: 'lobby', people: r.seats.length, left: r.closes - this.now() })
  }

  step() {
    const now = this.now()
    for (const r of this.rooms) if (!r.race && r.seats.length && (r.seats.length >= SEATS || now >= r.closes)) r.start(now, 1 + Math.floor(this.luck() * 1e9))
    this.rooms = this.rooms.filter(r => (r.race ? r.step(now) : r.seats.length > 0))
  }
}
