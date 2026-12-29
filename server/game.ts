import { campus, doorOf, type Pt } from '../shared/campus'
import { blocked, cleanNick, COUNTDOWN_MS, course, coursePoints, DOOR_R, HUNT_MS, KINDS, PICK_R, REVEAL_R, SENSE_R, SPEED, type Boards, type FromClient, type FromServer } from '../shared/rules'
import type { Store } from './store'

/** Allowance grows only with real time, so a stalled phone can catch up but nobody averages above SPEED. */
const CATCH_UP_S = 5
const TOLERANCE = 1.04
const WALL_SLACK = 0.35
const CROWD_R = 130
const CROWD_MAX = 24

type Item = { id: number; x: number; z: number; kind: number; seen: boolean; taken: boolean }
type Run = { mode: string; goAt: number; stops: Pt[]; next: number; items: Item[]; score: number; found: number; sense: number }
export type Player = {
  id: number; pid: string; nick: string; send: (m: FromServer) => void
  x: number; z: number; r: number; seenAt: number; budget: number; run: Run | null; known: Set<number>
}

const segDist = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az, len = dx * dx + dz * dz
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len)) : 0
  return Math.hypot(px - ax - dx * t, pz - az - dz * t)
}

const crossesWall = (ax: number, az: number, bx: number, bz: number) => {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8))
  for (let i = 1; i <= n; i++) if (blocked(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, -WALL_SLACK)) return true
  return false
}

export class Game {
  players = new Map<number, Player>()
  boards: Boards
  private nextId = 1
  private dirty = false

  constructor(private store: Store, private spots: Pt[], readonly deadline: number, private now: () => number = Date.now, private rand: () => number = Math.random) {
    this.boards = store.boards()
  }

  get closed() { return this.now() >= this.deadline }

  join(msg: Extract<FromClient, { t: 'hello' }>, send: Player['send']): Player | null {
    const name = cleanNick(msg.nick)
    if (!name.ok) return send({ t: 'nope', why: name.why }), null
    const who = this.store.enter(name.nick, typeof msg.token === 'string' ? msg.token : '', this.now())
    if (!who) return send({ t: 'nope', why: '이미 누가 쓰는 닉네임이에요.' }), null
    for (const p of this.players.values()) if (p.pid === who.pid) { p.send({ t: 'nope', why: '다른 창에서 이어서 하고 있어요.' }); this.leave(p) }
    const player: Player = { id: this.nextId++, pid: who.pid, nick: name.nick, send, x: campus.spawn[0], z: campus.spawn[1], r: 0, seenAt: this.now(), budget: 5, run: null, known: new Set() }
    this.players.set(player.id, player)
    this.dirty = true
    send({ t: 'welcome', id: player.id, nick: name.nick, token: who.token, code: who.code, boards: this.boards, now: this.now(), deadline: this.deadline, best: this.store.best(who.pid), online: this.players.size })
    return player
  }

  leave(p: Player) {
    if (!this.players.delete(p.id)) return
    for (const o of this.players.values()) o.known.delete(p.id)
    this.dirty = true
  }

  handle(p: Player, m: FromClient) {
    switch (m.t) {
      case 'start': return this.start(p, m.mode)
      case 'p': return this.move(p, m.x, m.z, m.r)
      case 'quit': p.run = null; return
      case 'ping': return p.send({ t: 'pong', c: Number(m.c) || 0, now: this.now() })
      case 'hello': return
    }
  }

  private start(p: Player, mode: string) {
    const c = course(mode)
    if (mode !== 'hunt' && !c) return p.send({ t: 'nope', why: '없는 코스예요.' })
    if (this.closed) return p.send({ t: 'nope', why: '대회가 끝났어요. 순위가 확정됐습니다.' })
    const stops = c ? c.stops.map(doorOf) : [campus.gate]
    ;[p.x, p.z] = stops[0]
    const goAt = this.now() + COUNTDOWN_MS
    p.seenAt = goAt
    p.budget = 0
    p.run = { mode, goAt, stops, next: 1, items: c ? [] : this.scatter(), score: 0, found: 0, sense: -1 }
    p.send({ t: 'begin', mode, x: p.x, z: p.z, wait: COUNTDOWN_MS, stops: c?.stops ?? [], ms: c ? 0 : HUNT_MS })
  }

  private scatter(): Item[] {
    const kinds = KINDS.flatMap((k, kind) => Array.from({ length: k.count }, () => kind))
    const pool = [...this.spots]
    return kinds.map((kind, id) => {
      const [[x, z]] = pool.splice(Math.floor(this.rand() * pool.length), 1)
      return { id, x, z, kind, seen: false, taken: false }
    })
  }

  private move(p: Player, x: number, z: number, r: number) {
    if (![x, z, r].every(Number.isFinite)) return
    const now = this.now()
    if (p.run && now < p.run.goAt) return
    p.budget = Math.min(SPEED * CATCH_UP_S, p.budget + (Math.max(0, now - p.seenAt) / 1000) * SPEED * TOLERANCE)
    p.seenAt = now
    const d = Math.hypot(x - p.x, z - p.z)
    if (d > p.budget + 0.6 || crossesWall(p.x, p.z, x, z)) return p.send({ t: 'snap', x: p.x, z: p.z })
    p.budget -= d
    const ax = p.x, az = p.z
    p.x = x; p.z = z; p.r = r
    if (p.run) this.progress(p, p.run, ax, az, now)
  }

  private progress(p: Player, run: Run, ax: number, az: number, now: number) {
    const ms = now - run.goAt
    if (run.mode === 'hunt') {
      if (ms >= HUNT_MS) return this.finish(p)
      const fresh: [number, number, number, number][] = []
      let sense = Infinity
      for (const it of run.items) {
        if (it.taken) continue
        const d = segDist(it.x, it.z, ax, az, p.x, p.z)
        if (d < PICK_R) {
          it.taken = true; run.found++; run.score += KINDS[it.kind].points
          p.send({ t: 'got', id: it.id, kind: it.kind, score: run.score, found: run.found })
          continue
        }
        if (d < REVEAL_R && !it.seen) { it.seen = true; fresh.push([it.id, it.x, it.z, it.kind]) }
        sense = Math.min(sense, d)
      }
      if (fresh.length) p.send({ t: 'near', items: fresh })
      const level = sense > SENSE_R ? 0 : Math.ceil(5 * (1 - sense / SENSE_R))
      if (level !== run.sense) { run.sense = level; p.send({ t: 'sense', v: level }) }
      if (run.found === run.items.length) this.finish(p)
      return
    }
    const [sx, sz] = run.stops[run.next]
    if (segDist(sx, sz, ax, az, p.x, p.z) > DOOR_R) return
    p.send({ t: 'cp', i: run.next, ms })
    if (++run.next === run.stops.length) this.finish(p)
  }

  private finish(p: Player) {
    const run = p.run!
    p.run = null
    const now = this.now(), hunt = run.mode === 'hunt'
    const ms = hunt ? Math.min(HUNT_MS, now - run.goAt) : now - run.goAt
    const score = hunt ? run.score : coursePoints(run.mode, ms)
    const saved = !this.closed
    if (saved) {
      this.store.record(p.pid, run.mode, ms, score, now)
      this.boards = this.store.boards()
      this.dirty = true
    }
    const rank = this.store.rank(p.pid, run.mode)
    p.send({ t: 'end', mode: run.mode, ms, score, best: this.store.best(p.pid)[run.mode] ?? 0, rank, found: run.found, saved })
  }

  /** Called 5 times a second. */
  tick() {
    const now = this.now(), all = [...this.players.values()]
    for (const p of all) if (p.run?.mode === 'hunt' && now - p.run.goAt >= HUNT_MS) this.finish(p)
    for (const p of all) {
      const near = all.filter(o => o !== p && Math.abs(o.x - p.x) < CROWD_R && Math.abs(o.z - p.z) < CROWD_R)
        .map(o => ({ o, d: Math.hypot(o.x - p.x, o.z - p.z) })).filter(e => e.d < CROWD_R).sort((a, b) => a.d - b.d).slice(0, CROWD_MAX)
      for (const { o } of near) if (!p.known.has(o.id)) { p.known.add(o.id); p.send({ t: 'who', id: o.id, nick: o.nick }) }
      p.send({ t: 'crowd', list: near.map(({ o }) => [o.id, Math.round(o.x * 10) / 10, Math.round(o.z * 10) / 10, Math.round(o.r * 100) / 100]) })
    }
  }

  private wasClosed = false

  /** Called every 2 seconds; also fires once when the contest closes. */
  announce() {
    if (!this.dirty && this.closed === this.wasClosed) return
    this.dirty = false
    this.wasClosed = this.closed
    for (const p of this.players.values()) p.send({ t: 'boards', boards: this.boards, online: this.players.size, closed: this.closed })
  }
}
