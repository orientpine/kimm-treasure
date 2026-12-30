import { Arena, OUT, type Rider } from '../shared/arena'
import { BEHIND, CODE, EVERY, LEAD_MS, packState, REST_MS, SEATS, trackOf, unpackInputs, type Hear, type Member, type Plan, type Say } from '../shared/duel'
import { IDLE, TICK, type Input } from '../shared/kart'
import { MACHINES } from '../shared/machines'
import { cleanNick } from '../shared/rules'

const MAX_ROOMS = 40, LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
/** How long a place in the waiting room is kept for a phone that went quiet: long enough to call one more friend from another app. AWAIT_MS is how long the others are held back for it when all of them are ready, and WAIT_MS how long a race waits for one. */
export const KEEP_MS = 120_000, AWAIT_MS = 20_000, WAIT_MS = 30_000
/** A waiting room nobody is in at the moment stays this long: whoever made it is most likely in another app, sending the link. */
export const EMPTY_MS = 5 * 60_000
/** A room in which nothing happens is closed. */
const IDLE_MS = 10 * 60_000
/** Words a phone may say in a second for long, and at once, as after a line that stood still for a while. */
const PER_SECOND = 45, AT_ONCE = 180
const MAX_RACE_MS = 6 * 60_000
/** What a phone pressed is good for this many ticks when nothing newer comes; then the machine rolls. */
const HOLD = 30

type Send = (m: string | Uint8Array) => void
/** One phone's line. It stands for a seat from the moment it has opened or entered a room. */
export type Line = { send: Send; close: () => void; seat: Seat | null; left: number; filled: number
  /** What kind of phone and browser, for finding out where friends get stuck. */
  phone: string }
/** Writes down what happened in a room, by a number of its own: neither its code nor anybody's name. In a file of its own, so that it can be erased with everything else. */
type Note = (room: number, did: string, more?: object) => void
type Seat = Member & { key: string; line: Line | null; gone: number
  /** Its machine in the race, and what was pressed for ticks still to come. */
  rider: Rider | null; pressed: Map<number, Input>; last: Input; lastAt: number }

export class Room {
  seats: Seat[] = []
  /** When the race began or begins; 0 while everybody waits. */
  go = 0
  firstHome = 0; busy: number
  /** How many have come home, whether they are still here or not. */
  homes = 0
  arena: Arena | null = null; plan: Plan | null = null; private slots = new Map<number, Plan['slots'][number]>()
  constructor(readonly code: string, now: number, readonly n = 0) { this.busy = now }
  /** Seconds since the start, for the journal; undefined in the waiting room. */
  since(now: number) { return this.go ? Math.round((now - this.go) / 1000) : undefined }

  /** Tells everybody how things stand. The list is short, so it always goes out whole and no word can be missed. */
  tell() {
    const list: Member[] = this.seats.map(({ id, nick, kind, ready, raced, place, ms, line }) => ({ id, nick, kind, ready, here: !!line, raced, place, ms }))
    for (const s of this.seats) s.line?.send(JSON.stringify({ t: 'room', code: this.code, you: s.id, key: s.key, go: this.go, ends: this.go && this.firstHome ? this.firstHome + REST_MS : 0, list } satisfies Hear))
  }
  /** The course and who stands where, to one phone or to all. */
  show(to?: Line) {
    if (!this.plan || !this.arena) return
    const s = JSON.stringify({ t: 'plan', go: this.go, plan: { ...this.plan, gone: [...this.arena.track.laid!.gone] }, riders: this.arena.riders.map(r => ({ id: r.id, kind: r.kind, slot: this.slots.get(r.id)! })) } satisfies Hear)
    if (to) to.send(s); else for (const q of this.seats) q.line?.send(s)
  }
  race(plan: Plan, go: number) {
    this.plan = plan; this.go = go; this.firstHome = this.homes = 0
    this.arena = new Arena(trackOf(plan), plan.blocks)
    this.slots.clear()
    for (const s of this.seats) {
      s.raced = !!s.line; s.ready = false; s.place = s.ms = 0; s.pressed.clear(); s.last = IDLE; s.lastAt = 0; s.rider = null
      if (!s.raced) continue
      const slot = plan.slots[this.slots.size]
      this.slots.set(s.id, slot); s.rider = this.arena.add(s.id, s.kind, slot)
    }
    // names first: they are written over the machines when the course arrives
    this.tell(); this.show()
  }
}

/** Rooms for friends, and the races in them. Nothing that happens here ever gets near the board: no ticket is given out for it. */
export class Duels {
  rooms = new Map<string, Room>()
  constructor(private plan: () => Plan, private now: () => number = () => performance.now(), private luck: () => number = Math.random, private note: Note = () => {}) {}
  private made = 0

  line(send: Send, close: () => void, phone = ''): Line { return { send, close, seat: null, left: AT_ONCE, filled: this.now(), phone } }
  private no(l: Line, why: string) { l.send(JSON.stringify({ t: 'no', why } satisfies Hear)); return true }
  private roomOf(s: Seat) { for (const r of this.rooms.values()) if (r.seats.includes(s)) return r; return null }

  /** False when the line should be cut. */
  message(l: Line, raw: string | Uint8Array): boolean {
    const now = this.now()
    l.left = Math.min(AT_ONCE, l.left + ((now - l.filled) / 1000) * PER_SECOND); l.filled = now
    if (l.left < 1) return false
    l.left--
    if (typeof raw !== 'string') return this.press(l, raw)
    if (raw.length > 2048) return false
    let m: Say
    try { m = JSON.parse(raw) } catch { return false }
    if (typeof m !== 'object' || !m) return false
    const s = l.seat, room = s && this.roomOf(s), kindOk = (k: unknown): k is number => Number.isInteger(k) && !!MACHINES[k as number]
    if (m.t === 'ping') { if (!Number.isFinite(m.at)) return false; l.send(JSON.stringify({ t: 'pong', at: m.at, now } satisfies Hear)); return true }
    if (m.t === 'open' || m.t === 'enter') {
      if (s || !kindOk(m.kind)) return false
      let r: Room | undefined
      if (m.t === 'enter') {
        const code = String(m.room).toUpperCase()
        r = CODE.test(code) ? this.rooms.get(code) : undefined
        if (!r) return this.no(l, '그 방이 없어요. 코드를 다시 확인해 주세요.')
        if (r.seats.length >= SEATS) this.note(r.n, '차서 못 들어옴', { phone: l.phone })
        if (r.seats.length >= SEATS) return this.no(l, `방이 찼어요. ${SEATS}명까지 들어갈 수 있어요.`)
      } else {
        // whoever opens rooms and walks away must not shut everybody else out: the one left alone the longest makes place
        if (this.rooms.size >= MAX_ROOMS) { const [old] = [...this.rooms.values()].filter(o => !o.go && !o.seats.some(q => q.line)).sort((a, b) => a.busy - b.busy); if (old) this.rooms.delete(old.code) }
        if (this.rooms.size >= MAX_ROOMS) return this.no(l, '지금은 방이 다 찼어요. 조금 뒤에 다시 해 주세요.')
        let code = ''
        do code = Array.from({ length: 4 }, () => LETTERS[Math.floor(this.luck() * LETTERS.length)]).join(''); while (this.rooms.has(code))
        this.rooms.set(code, r = new Room(code, now, ++this.made))
      }
      // nor one that somebody who left still has a machine under
      const id = [0, 1, 2, 3, 4, 5, 6, 7].find(i => !r.seats.some(o => o.id === i) && !r.arena?.riders.some(o => o.id === i))!
      const seat: Seat = { id, nick: '', kind: m.kind, ready: false, here: true, raced: false, place: 0, ms: 0, key: crypto.randomUUID(), line: l, gone: 0, rider: null, pressed: new Map(), last: IDLE, lastAt: 0 }
      r.seats.push(seat); seat.nick = this.named(r, seat, m.nick); l.seat = seat; r.busy = now
      this.note(r.n, m.t === 'open' ? '만듦' : '들어옴', { id, phone: l.phone, here: r.seats.length, racing_s: r.since(now) })
      r.tell()
      return true
    }
    if (m.t === 'back') {
      if (s || typeof m.key !== 'string') return false
      for (const r of this.rooms.values()) for (const o of r.seats) if (o.key === m.key) {
        // the server may not have noticed yet that the old line is dead
        const old = o.line
        this.note(r.n, '돌아옴', { id: o.id, phone: l.phone, away_s: o.gone ? Math.round((now - o.gone) / 1000) : 0, racing_s: r.since(now) })
        if (old) { old.seat = null; old.close() }
        o.line = l; o.gone = 0; l.seat = o
        // what was chosen while the line was down comes first: the others may only have been waiting for this one
        if (m.set && kindOk(m.set.kind)) this.choose(r, o, m.set)
        this.start(r, now)
        r.tell(); r.show(l)
        return true
      }
      return this.no(l, '방이 닫혔어요.')
    }
    if (!s || !room) return m.t === 'bye' || this.no(l, '방이 닫혔어요.')
    if (m.t === 'bye') { this.note(room.n, '스스로 나감', { id: s.id, racing_s: room.since(now), home: !!s.place }); this.drop(room, s); l.seat = null; return true }
    if (m.t === 'set') {
      if (!kindOk(m.kind)) return false
      room.busy = now
      this.choose(room, s, m)
      this.start(room, now)
      room.tell()
      return true
    }
    return false
  }

  /** What is being raced with stays as it is. */
  private choose(r: Room, s: Seat, m: Extract<Say, { t: 'set' }>) { if (!(r.go && s.raced)) { s.kind = m.kind; s.nick = this.named(r, s, m.nick); s.ready = m.ready === true } }

  private named(r: Room, s: Seat, wish: unknown) {
    const n = cleanNick(typeof wish === 'string' ? wish : ''), nick = n.ok ? n.nick : `손님${s.id + 1}`, taken = (v: string) => r.seats.some(o => o !== s && o.nick === v)
    if (!taken(nick)) return nick
    let i = s.id + 1; while (taken(`${nick.slice(0, 8)}${i}`)) i++
    return `${nick.slice(0, 8)}${i}`
  }

  /** Off they go as soon as two or more are here and all of them are ready. */
  private start(r: Room, now: number) {
    const here = r.seats.filter(s => s.line)
    if (r.go || here.length < 2 || !here.every(s => s.ready) || r.seats.some(s => !s.line && now - s.gone < AWAIT_MS)) return
    let plan: Plan
    try { plan = this.plan() } catch { this.note(r.n, '코스를 못 뽑음'); for (const s of r.seats) s.ready = false; r.tell(); return }
    r.race(plan, now + LEAD_MS)
    this.note(r.n, '출발', { racers: here.length })
  }

  /** What was pressed, for ticks the server has not come to yet; anything for earlier ones is too late. False for nonsense. */
  private press(l: Line, raw: Uint8Array) {
    const s = l.seat, room = s && this.roomOf(s), arena = room?.arena, m = unpackInputs(raw)
    if (!m) return false
    if (!s?.rider || !arena) return true
    m.list.forEach((i, n) => { const t = m.from + n; if (t > arena.tick && t < arena.tick + 240) s.pressed.set(t, i) })
    return true
  }

  /** The line broke. In a race the place is kept to the end, in the waiting room for a while. */
  leave(l: Line) { const s = l.seat, r = s && this.roomOf(s); l.seat = null; if (!s || s.line !== l) return; s.line = null; s.gone = this.now(); if (r) { this.note(r.n, '끊김', { id: s.id, phone: l.phone, racing_s: r.since(s.gone), home: !!s.place, ready: s.ready }); this.start(r, s.gone); r.tell() } }
  private drop(r: Room, s: Seat) { if (s.rider && !s.rider.home) s.rider.home = OUT; r.seats = r.seats.filter(o => o !== s); if (!r.seats.length) this.rooms.delete(r.code); else { this.start(r, this.now()); r.tell() } }

  private all(r: Room, m: Hear) { const s = JSON.stringify(m); for (const q of r.seats) q.line?.send(s) }

  /** Moves every race on. A room that goes wrong is closed and costs the others nothing. */
  step(wrong: (e: unknown) => void = e => { throw e }) {
    const now = this.now()
    for (const r of [...this.rooms.values()]) try { this.tick(r, now) } catch (e) { this.rooms.delete(r.code); for (const s of r.seats) if (s.line) { s.line.seat = null; this.no(s.line, '방에 문제가 생겨 닫았어요. 다시 만들어 주세요.') } wrong(e) }
  }
  private tick(r: Room, now: number) {
    const arena = r.arena
    if (r.go && arena) {
      const due = Math.floor((now - r.go) / (TICK * 1000)) - BEHIND
      // a server that stood still must not try to catch up for ever
      for (let n = 0; arena.tick < due && n < 120; n++) {
        for (const s of r.seats) {
          if (!s.rider) continue
          const t = arena.tick + 1, i = s.pressed.get(t)
          if (i) { s.pressed.delete(t); s.last = i; s.lastAt = t }
          // held on while the line stumbles, but a button pressed once is not pressed again
          s.rider.input = i ?? (t - s.lastAt < HOLD ? { ...s.last, fire: false, back: false } : IDLE)
        }
        const { came, shoved } = arena.step()
        for (const c of came) { const s = r.seats.find(o => o.rider === c); if (s) { s.place = r.homes + 1; s.ms = Math.round(c.home * TICK * 1000) } r.homes++; r.firstHome ||= now }
        if (shoved.length) this.all(r, { t: 'gone', cars: shoved })
        if (came.length) r.tell()
        if (arena.tick % EVERY === 0) { const b = packState(arena.tick, arena.riders); for (const s of r.seats) s.line?.send(b) }
      }
      const out = r.seats.filter(s => s.rider && !s.place && !(s.gone && now - s.gone > WAIT_MS))
      if (!out.length || (r.firstHome && now - r.firstHome > REST_MS) || now - r.go > MAX_RACE_MS) { this.note(r.n, '판 끝', { racing_s: r.since(now), home: r.homes, not_home: out.length, cut_off: r.seats.filter(s => s.rider && !s.place && !s.line).length }); r.go = 0; r.arena = r.plan = null; r.busy = now; for (const s of r.seats) s.rider = null; this.all(r, { t: 'end' }); r.tell() }
    } else {
      for (const s of [...r.seats]) if (!s.line && now - s.gone > (r.seats.some(o => o.line) ? KEEP_MS : EMPTY_MS)) this.drop(r, s)
      // those who are ready have waited long enough for the one who is away
      if (r.seats.some(s => !s.line)) this.start(r, now)
    }
    if (!r.go && this.rooms.has(r.code) && now - r.busy > IDLE_MS) { for (const s of r.seats) if (s.line) { this.no(s.line, '오래 쉬어서 방을 닫았어요.'); s.line.seat = null } this.rooms.delete(r.code) }
  }
}
