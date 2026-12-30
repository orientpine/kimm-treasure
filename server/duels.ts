import { CODE, LEAD_MS, REST_MS, SEATS, SIZE, unpack, type Hear, type Member, type Say } from '../shared/duel'
import { MACHINES } from '../shared/machines'
import { cleanNick, MAX_RUN_MS } from '../shared/rules'

const MAX_ROOMS = 40, LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
/** How long a place in the waiting room is kept for a phone that went quiet, and how long a race waits for one. */
export const KEEP_MS = 20_000, WAIT_MS = 30_000
/** A room in which nothing happens is closed. */
const IDLE_MS = 10 * 60_000
/** Words a phone may say in a second. */
const PER_SECOND = 30
/** Places are passed on this often. */
const PASS_MS = 1000 / 15
/** Clocks on two phones never agree better than this. */
const SLACK_MS = 400
/** Nothing here is faster, in metres a second, and a machine put back on the road jumps no further than this. */
const REACH = 60, JUMP = 80

type Send = (m: string | Uint8Array) => void
/** One phone's line. It stands for a seat from the moment it has opened or entered a room. */
export type Line = { send: Send; close: () => void; seat: Seat | null; heard: number; window: number }
type Seat = Member & { key: string; line: Line | null; gone: number; last: Uint8Array | null; lastAt: number; x: number; z: number; tick: number }

export class Room {
  seats: Seat[] = []
  /** When the race began or begins; 0 while everybody waits. */
  go = 0
  firstHome = 0; busy: number; passed = 0
  constructor(readonly code: string, now: number) { this.busy = now }

  /** Tells everybody how things stand. The list is short, so it always goes out whole and no word can be missed. */
  tell() {
    const list: Member[] = this.seats.map(({ id, nick, kind, ready, raced, ms, line }) => ({ id, nick, kind, ready, here: !!line, raced, ms }))
    for (const s of this.seats) s.line?.send(JSON.stringify({ t: 'room', code: this.code, you: s.id, key: s.key, go: this.go, list } satisfies Hear))
  }
}

/** Rooms for friends. Knows nothing of driving: it passes places on, starts everybody at the same moment, and has judge drive a run again to learn its time. */
export class Duels {
  rooms = new Map<string, Room>()
  constructor(private judge: (trace: string) => { kind: number; ms: number } | null, private now: () => number = () => performance.now(), private luck: () => number = Math.random) {}

  line(send: Send, close: () => void): Line { return { send, close, seat: null, heard: 0, window: 0 } }
  private no(l: Line, why: string) { l.send(JSON.stringify({ t: 'no', why } satisfies Hear)); return true }
  private roomOf(s: Seat) { for (const r of this.rooms.values()) if (r.seats.includes(s)) return r; return null }

  /** False when the line should be cut. */
  message(l: Line, raw: string | Uint8Array): boolean {
    const now = this.now()
    if (now - l.window > 1000) { l.window = now; l.heard = 0 }
    if (++l.heard > PER_SECOND) return false
    if (typeof raw !== 'string') { this.place(l, raw, now); return true }
    let m: Say
    try { m = JSON.parse(raw) } catch { return false }
    if (typeof m !== 'object' || !m) return false
    const s = l.seat, room = s && this.roomOf(s), kindOk = (k: unknown): k is number => Number.isInteger(k) && !!MACHINES[k as number]
    if (m.t !== 'home' && raw.length > 2048) return false
    if (m.t === 'ping') { if (!Number.isFinite(m.at)) return false; l.send(JSON.stringify({ t: 'pong', at: m.at, now } satisfies Hear)); return true }
    if (m.t === 'open' || m.t === 'enter') {
      if (s || !kindOk(m.kind)) return false
      let r: Room | undefined
      if (m.t === 'enter') {
        const code = String(m.room).toUpperCase()
        r = CODE.test(code) ? this.rooms.get(code) : undefined
        if (!r) return this.no(l, '그 방이 없어요. 코드를 다시 확인해 주세요.')
        if (r.seats.length >= SEATS) return this.no(l, `방이 찼어요. ${SEATS}명까지 들어갈 수 있어요.`)
      } else {
        if (this.rooms.size >= MAX_ROOMS) return this.no(l, '지금은 방이 다 찼어요. 조금 뒤에 다시 해 주세요.')
        let code = ''
        do code = Array.from({ length: 4 }, () => LETTERS[Math.floor(this.luck() * LETTERS.length)]).join(''); while (this.rooms.has(code))
        this.rooms.set(code, r = new Room(code, now))
      }
      const id = [0, 1, 2, 3].find(i => !r.seats.some(o => o.id === i))!
      const seat: Seat = { id, nick: '', kind: m.kind, ready: false, here: true, raced: false, ms: null, key: crypto.randomUUID(), line: l, gone: 0, last: null, lastAt: 0, x: 0, z: 0, tick: 0 }
      r.seats.push(seat); seat.nick = this.named(r, seat, m.nick); l.seat = seat; r.busy = now
      r.tell()
      return true
    }
    if (m.t === 'back') {
      if (s || typeof m.key !== 'string') return false
      for (const r of this.rooms.values()) for (const o of r.seats) if (o.key === m.key) {
        // the server may not have noticed yet that the old line is dead
        const old = o.line
        if (old) { old.seat = null; old.close() }
        o.line = l; o.gone = 0; l.seat = o
        r.tell()
        return true
      }
      return this.no(l, '방이 닫혔어요.')
    }
    if (!s || !room) return m.t === 'bye' || this.no(l, '방이 닫혔어요.')
    if (m.t === 'bye') { this.drop(room, s); l.seat = null; return true }
    if (m.t === 'set') {
      if (!kindOk(m.kind)) return false
      room.busy = now
      // what is being raced with stays as it is
      if (!(room.go && s.raced)) { s.kind = m.kind; s.nick = this.named(room, s, m.nick); s.ready = m.ready === true }
      this.start(room, now)
      room.tell()
      return true
    }
    if (m.t === 'home') {
      if (typeof m.trace !== 'string' || !room.go || !s.raced || s.ms !== null) return true
      const run = this.judge(m.trace)
      // driven again it must get home, with the machine chosen, and not sooner than the clock allows
      if (!run || run.kind !== s.kind || run.ms > now - room.go + SLACK_MS) return this.no(l, '골인을 확인하지 못했어요.')
      s.ms = run.ms; room.firstHome ||= now
      room.tell()
      return true
    }
    return false
  }

  private named(r: Room, s: Seat, wish: unknown) {
    const n = cleanNick(typeof wish === 'string' ? wish : ''), nick = n.ok ? n.nick : `손님${s.id + 1}`, taken = (v: string) => r.seats.some(o => o !== s && o.nick === v)
    return taken(nick) ? `${nick.slice(0, 8)}${s.id + 1}` : nick
  }

  /** Off they go as soon as two or more are here and all of them are ready. */
  private start(r: Room, now: number) {
    const here = r.seats.filter(s => s.line)
    if (r.go || here.length < 2 || !here.every(s => s.ready)) return
    r.go = now + LEAD_MS; r.firstHome = 0
    for (const s of r.seats) { s.raced = !!s.line; s.ms = null; s.last = null; s.tick = 0; s.ready = false }
  }

  private place(l: Line, raw: Uint8Array, now: number) {
    const s = l.seat, room = s && this.roomOf(s)
    if (!s || !room?.go || !s.raced || raw.byteLength !== SIZE) return
    const [p] = unpack(raw)
    // older news than what is known, or from the future, or from where no machine could be
    if (p.tick <= s.tick && s.last || p.tick * (1000 / 60) > now - room.go + 2000) return
    if (s.last && Math.hypot(p.x - s.x, p.z - s.z) > JUMP + ((now - s.lastAt) / 1000) * REACH) return
    s.last = Uint8Array.from(raw); s.last[0] = s.id
    s.lastAt = now; s.x = p.x; s.z = p.z; s.tick = p.tick
  }

  /** The line broke. In a race the place is kept to the end, in the waiting room for a while. */
  leave(l: Line) { const s = l.seat, r = s && this.roomOf(s); l.seat = null; if (!s || s.line !== l) return; s.line = null; s.gone = this.now(); if (r) { this.start(r, s.gone); r.tell() } }
  private drop(r: Room, s: Seat) { r.seats = r.seats.filter(o => o !== s); if (!r.seats.length) this.rooms.delete(r.code); else { this.start(r, this.now()); r.tell() } }

  step() {
    const now = this.now()
    for (const r of [...this.rooms.values()]) {
      if (r.go) {
        if (now - r.passed >= PASS_MS) {
          r.passed = now
          for (const s of r.seats) {
            const others = r.seats.flatMap(o => (o !== s && o.last ? [o.last] : []))
            if (!others.length || !s.line) continue
            const b = new Uint8Array(others.length * SIZE)
            others.forEach((o, i) => b.set(o, i * SIZE)); s.line.send(b)
          }
        }
        const out = r.seats.filter(s => s.raced && s.ms === null && !(s.gone && now - s.gone > WAIT_MS))
        if (!out.length || (r.firstHome && now - r.firstHome > REST_MS) || now - r.go > MAX_RUN_MS) { r.go = 0; r.busy = now; for (const s of r.seats) s.line?.send(JSON.stringify({ t: 'end' } satisfies Hear)); r.tell() }
      } else for (const s of [...r.seats]) if (!s.line && now - s.gone > KEEP_MS) this.drop(r, s)
      if (!r.go && this.rooms.has(r.code) && now - r.busy > IDLE_MS) { for (const s of r.seats) if (s.line) { this.no(s.line, '오래 쉬어서 방을 닫았어요.'); s.line.seat = null } this.rooms.delete(r.code) }
    }
  }
}
