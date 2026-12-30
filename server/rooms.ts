import { TICK } from '../shared/kart'
import { ITEMS, Race, type Happening } from '../shared/race'
import { drive, RIVALS } from '../shared/rival'
import { cleanNick } from '../shared/rules'
import { MACHINES } from '../shared/machines'
import { track, tracks, type Track } from '../shared/tracks'
import { pack, SIZE, unpack, type Entry, type Hear, type Say } from '../shared/wire'

export const SEATS = 8
/** How long the first one in waits for others, and the countdown everyone sees. */
export const GATHER_MS = 5000, LIGHTS_MS = 3400
const MAX_ROOMS = 60, MAX_RACE_MS = 5 * 60_000, AFTER_FIRST_MS = 45_000, SEND_EVERY = 3
/** How long a place is kept for a phone that lost its line. */
export const KEEP_MS = 3500
const MISSED = 80
/** Ticks after which a silent phone's last word no longer tells the others where its kart is; the server's own copy does. */
const QUIET = 60
/** Traps one player may have lying about; the game itself never gets near this. */
const TRAPS = 12
/** Metres before the line at which a claim to have finished is believed; the server's view of a kart lags a little. */
const NEARLY = 80
/** Metres behind the line at which a kart has finished even if its word of it got lost. */
const PAST = 10
/** Metres a second, from the start, that not even a kart boosting all the way keeps up (it manages 37.5), and a little room on top. */
const REACH = 40, ROOM = 40
const MS = TICK * 1000

export type Seat = { send: (m: string | Uint8Array) => void; close: () => void; room: Room | null; id: number; nick: string; kind: number; last: Uint8Array | null; heard: number; window: number
  /** Lets a phone whose line broke take its own place again. */
  key: string
  /** Boxes taken and not yet used, as far as the server knows. */
  items: number
  /** A trap just laid: the item it came from is paid for, and the word of using it is still to come. */
  laid: 'dirt' | 'cone' | null
  /** When the line broke, or 0; what was said meanwhile waits here. */
  gone: number; missed: string[]
  /** The line this player speaks through now. A new one stands in for the old one and points at it. */
  line: Seat | null; stands: Seat | null }

export class Room {
  race: Race | null = null
  seats: Seat[] = []
  go = 0
  why = ''
  private firstDone = 0
  private entries: Entry[] = []
  constructor(readonly course: Track, readonly closes: number) {}

  tell(m: Hear, but?: Seat) { const s = JSON.stringify(m); for (const q of this.seats) if (q !== but) { if (!q.gone) q.send(s); else if (q.missed.length < MISSED) q.missed.push(s) } }

  start(now: number, seed: number) {
    this.go = now + LIGHTS_MS
    const names = RIVALS.map((n, i) => [n, (seed * (i + 3) * 7919) % 104729] as const).sort((a, b) => a[1] - b[1]).map(v => v[0]).filter(n => !this.seats.some(s => s.nick === n))
    this.seats.forEach((s, i) => { s.id = i })
    // people start behind the computer karts, in the order they came
    const bots = SEATS - this.seats.length
    this.entries = [...this.seats.map((s, i): Entry => ({ id: s.id, nick: s.nick, kind: s.kind, slot: bots + i, human: true })), ...Array.from({ length: bots }, (_, i): Entry => ({ id: this.seats.length + i, nick: names[i], kind: (seed + i) % MACHINES.length, slot: i, human: false }))]
    this.race = new Race(this.course, seed, true, id => !this.seats.some(s => s.id === id))
    for (const e of this.entries) this.race.join(e.id, e.nick, e.kind, e.slot)
    for (const s of this.seats) s.send(JSON.stringify({ t: 'start', you: s.id, key: s.key, seed, go: this.go, now, list: this.entries } satisfies Hear))
  }

  /** False once this race is over and can be forgotten. */
  step(now: number) {
    const race = this.race!, human = (id: number) => this.seats.some(s => s.id === id)
    for (const s of this.seats) if (s.gone && now - s.gone > KEEP_MS) { this.seats = this.seats.filter(o => o !== s); s.room = null; this.tell({ t: 'left', id: s.id }) }
    if (!this.seats.length) return false
    const due = Math.floor((now - this.go) / MS)
    // a stalled machine must not try to catch up for ever
    for (let n = 0; race.tick < due && n < 240; n++) {
      for (const r of race.racers) if (!human(r.id)) drive(race, r, human)
      const did = race.advance().filter(e => e.t !== 'got')
      // someone whose word of finishing got lost has still finished
      for (const r of race.racers) if (!r.done && human(r.id) && r.k.lap >= race.track.laps && r.k.gone > race.track.length + PAST) { r.done = race.tick; did.push({ t: 'done', who: r.id, tick: race.tick }) }
      if (did.length) this.tell({ t: 'did', list: did })
      if (race.tick % SEND_EVERY === 0) {
        const all = race.racers.map(r => (race.tick - r.told > QUIET ? null : this.seats.find(s => s.id === r.id)?.last) ?? pack(r.id, race.tick, r.k, r.input)), b = new Uint8Array(all.length * SIZE)
        all.forEach((p, i) => b.set(p, i * SIZE))
        for (const s of this.seats) if (!s.gone) s.send(b)
      }
    }
    const people = race.racers.filter(r => human(r.id))
    if (!this.firstDone && people.some(r => r.done)) this.firstDone = now
    if (people.every(r => r.done) || (this.firstDone && now - this.firstDone > AFTER_FIRST_MS) || now - this.go > MAX_RACE_MS) { this.tell({ t: 'end' }); this.why = people.every(r => r.done) ? '모두 완주' : '시간 다 됨'; for (const s of [...this.seats]) { s.room = null; s.close() } this.seats = []; return false }
    return true
  }

  /** What a phone claims, rebuilt from parts that make sense; null for anything else. */
  private checked(race: Race, seat: Seat, e: Happening): Happening | null {
    const id = seat.id
    const whole = (v: unknown, to: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < to
    if (typeof e !== 'object' || !e) return null
    if (e.t === 'took') {
      if (e.who !== id || !whole(e.box, race.boxes.length)) return null
      const b = race.boxes[e.box], k = race.find(id)!.k
      if (Math.hypot(b.x - k.x, b.z - k.z) > 160) return null
      seat.items = Math.min(2, seat.items + 1)
      return { t: 'took', who: id, box: e.box }
    }
    if (e.t === 'used') {
      if (e.who !== id || typeof e.item !== 'string' || !Object.hasOwn(ITEMS, e.item)) return null
      if (seat.laid === e.item) seat.laid = null
      else if (seat.items > 0) seat.items--
      else return null
      return { t: 'used', who: id, item: e.item, prey: whole(e.prey, SEATS) && e.prey !== id ? e.prey : -1 }
    }
    if (e.t === 'hit') return e.who === id && whole(e.trap, SEATS * 1000) && whole(e.by, SEATS) ? { t: 'hit', who: id, trap: e.trap, by: e.by, saved: e.saved === true } : null
    // a finish is dated by its arrival, give or take a slow line
    if (e.t === 'done') return e.who === id && !race.find(id)!.done && race.find(id)!.k.gone > race.track.length - NEARLY ? { t: 'done', who: id, tick: Math.max(race.tick - 90, Math.min(race.tick, Number.isFinite(e.tick) ? e.tick : race.tick)) } : null
    if (e.t !== 'laid' || typeof e.trap !== 'object' || !e.trap) return null
    const { kind, at, x, z, born, id: trap } = e.trap, me = race.find(id)!.k, mine = race.traps.filter(t => t.by === id).length
    if ((kind !== 'dirt' && kind !== 'cone') || mine >= TRAPS || !whole(at, race.track.line.length) || !whole(trap, SEATS * 1000) || Math.floor(trap / 1000) !== id || !whole(born, race.tick + 90) || born < race.tick - 240) return null
    // near the kart that laid it, wherever a slow line has let it get to since
    if (![x, z].every(Number.isFinite) || Math.hypot(x - me.x, z - me.z) > 160) return null
    if (seat.items < 1) return null
    seat.items--; seat.laid = kind
    const s = race.track.line[at], off = Math.max(-s.edge, Math.min(s.edge, (x - s.x) * -s.dz + (z - s.z) * s.dx))
    return { t: 'laid', trap: { id: trap, kind, by: id, x: s.x - s.dz * off, y: s.y, z: s.z + s.dx * off, at, off, born } }
  }

  hear(s: Seat, list: Happening[]) {
    const race = this.race
    if (!race) return
    const fair = list.slice(0, 12).map(e => this.checked(race, s, e)).filter(e => e !== null)
    for (const e of fair) race.told(e)
    if (fair.length) this.tell({ t: 'did', list: fair }, s)
  }
}

/** Finds people to race with and keeps every race going. */
export class Rooms {
  rooms: Room[] = []
  constructor(private now: () => number = () => performance.now(), private luck: () => number = Math.random, private log: (what: string, more: object) => void = () => {}) {}

  seat(send: Seat['send'], close: Seat['close']): Seat { return { send, close, room: null, id: -1, nick: '', kind: 0, last: null, heard: 0, window: 0, key: crypto.randomUUID(), items: 0, laid: null, gone: 0, missed: [], line: null, stands: null } }

  /** False when the sender should be let go. */
  message(line: Seat, raw: string | Uint8Array) {
    const s = line.stands ?? line
    if (s.line && s.line !== line) return false
    const now = this.now()
    if (now - s.window > 1000) { s.window = now; s.heard = 0 }
    if (++s.heard > 90) return false
    if (typeof raw !== 'string') {
      if (raw.byteLength !== SIZE || !s.room?.race) return true
      const [p] = unpack(raw)
      p.id = s.id; raw = Uint8Array.from(raw); raw[0] = s.id
      const race = s.room.race, r = race.find(s.id)!, { k, input, told } = r
      race.put(s.id, p.k, p.input, p.tick)
      // judged by the clock alone, so a burst of honest news after a stall is fine and one refusal never leads to the next
      if (!(r.k.gone < ROOM + race.tick * TICK * REACH)) { r.k = k; r.input = input; r.told = told; return true }
      s.last = raw
      return true
    }
    let m: Say
    try { m = JSON.parse(raw) } catch { return false }
    if (typeof m !== 'object' || !m) return false
    // fields come from outside: anything of the wrong kind is refused before it is used
    if (m.t === 'ping') { if (!Number.isFinite(m.at)) return false; s.send(JSON.stringify({ t: 'pong', at: m.at, now } satisfies Hear)) }
    else if (m.t === 'did' && Array.isArray(m.list)) s.room?.hear(s, m.list)
    else if (m.t === 'back' && !s.room) return typeof m.key === 'string' && typeof m.why === 'string' && this.back(line, m.key, m.why.slice(0, 120))
    else if (m.t === 'join' && !s.room) return tracks.some(t => t.id === m.course) && Number.isInteger(m.kind) && this.join(s, m)
    return true
  }

  private back(line: Seat, key: string, why: string) {
    const now = this.now(), room = this.rooms.find(r => r.seats.some(s => s.key === key)), s = room?.seats.find(o => o.key === key)
    this.log('다시 붙음', { ok: !!s, gap_ms: s?.gone ? Math.round(now - s.gone) : null, phone_says: why })
    if (!s) return false
    // the server may not have noticed yet that the old line is dead
    const old = s.gone ? null : s.close
    line.stands = s; s.line = line; s.send = line.send; s.close = line.close; s.gone = 0
    old?.()
    s.send(JSON.stringify({ t: 'back' } satisfies Hear))
    for (const m of s.missed.splice(0)) s.send(m)
    return true
  }

  private join(s: Seat, m: Extract<Say, { t: 'join' }>) {
    const name = cleanNick(m.nick), course = track(m.course), now = this.now()
    let room = this.rooms.find(r => !r.race && r.course === course && r.seats.length < SEATS)
    if (!room) { if (this.rooms.length >= MAX_ROOMS) return false; this.rooms.push(room = new Room(course, now + GATHER_MS)) }
    s.nick = name.ok ? name.nick : `손님${100 + Math.floor(this.luck() * 900)}`
    while (room.seats.some(o => o.nick === s.nick)) s.nick = `${s.nick.slice(0, 8)}${2 + Math.floor(this.luck() * 97)}`
    s.kind = Math.abs(m.kind) % MACHINES.length; s.room = room
    room.seats.push(s)
    room.tell({ t: 'lobby', people: room.seats.length, left: room.closes - now })
    return true
  }

  leave(line: Seat) {
    const s = line.stands ?? line, r = s.room
    if (!r || (s.line && s.line !== line)) return
    if (r.race) { s.gone = this.now(); return }
    s.room = null
    r.seats = r.seats.filter(o => o !== s)
    r.tell({ t: 'lobby', people: r.seats.length, left: r.closes - this.now() })
  }

  step() {
    const now = this.now()
    for (const r of this.rooms) if (!r.race && r.seats.length && (r.seats.length >= SEATS || now >= r.closes)) r.start(now, 1 + Math.floor(this.luck() * 1e9))
    this.rooms = this.rooms.filter(r => (r.race ? r.step(now) : r.seats.length > 0))
  }
}
