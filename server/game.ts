import { randomBytes, randomInt } from 'node:crypto'
import { campus, type Pt } from '../shared/campus'
import { cleanNick, coursePoints, digest, GRACE_MS, KINDS, MAP, MAX_AGO_MS, MAX_RUN_MS, MAX_TRACE, type Answer, type Ask, type Boards, type Standing, type Ticket } from '../shared/rules'
import { readTrace, Run, seal, settle, type Item } from '../shared/run'
import type { Store } from './store'
import { throughThinWall } from './thin'

const CLOCK_SLACK_MS = 300
/** A start signal is dated by its arrival, so a slow one makes the run look later than it was. Up to the longest a phone waits for an answer, that is doubt and not proof of being late. */
const SIGNAL_DOUBT_MS = 9000
/** The phone itself says how long ago it started. Beyond a normal wait that is only a claim, so a late run resting on it is held. */
const PROMPT_MS = 15_000
const MAX_SAMPLES = 9000
/** Held runs are approved by another process, so the boards are read again this often. */
const BOARDS_MS = 5000
const MODES = ['hunt', ...campus.courses.map(c => c.id)]
const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const nope = (why: string): Answer => ({ t: 'nope', why })

export class Game {
  private boards: Boards
  /** Which walls and which treasure spots a ticket was made for. */
  readonly map: string
  private readAt: number
  private waiting: number
  /** One refusal settles a ticket: the same trace can never pass later. */
  private refused = new Set<string>()

  constructor(private store: Store, private spots: Pt[], readonly deadline: number, private now: () => number = Date.now) {
    this.map = digest(MAP + JSON.stringify(spots))
    this.boards = store.boards()
    this.waiting = store.held().length
    this.readAt = now()
  }

  private get closed() { return this.now() >= this.deadline }

  standing(): Standing {
    const now = this.now()
    if (now - this.readAt >= BOARDS_MS) { this.boards = this.store.boards(); this.waiting = this.store.held().length; this.readAt = now }
    return { map: MAP, waiting: this.waiting, boards: this.boards, phase: now < this.deadline ? 'open' : now < this.deadline + GRACE_MS ? 'settling' : 'final', now }
  }

  answer(m: Ask): Answer {
    switch (m?.t) {
      case 'boards': return { t: 'boards', ...this.standing() }
      case 'join': return this.join(m)
      case 'start': return this.start(m)
      case 'go': if (typeof m.run === 'string' && m.ago <= MAX_AGO_MS && !this.closed) this.store.go(m.run, this.now() - Math.max(0, m.ago), this.now()); return { t: 'ok' }
      case 'finish': return this.finish(m)
      default: return nope('알 수 없는 요청이에요.')
    }
  }

  private join(m: Extract<Ask, { t: 'join' }>): Answer {
    const name = cleanNick(m.nick)
    if (!name.ok) return nope(name.why)
    const who = this.store.enter(name.nick, typeof m.token === 'string' ? m.token : '', this.now())
    if (!who) return nope('이미 누가 쓰는 닉네임이에요.')
    this.boards = this.store.boards()
    return { t: 'welcome', nick: name.nick, token: who.token, code: who.code, best: this.store.best(who.pid), next: this.closed ? [] : MODES.map(mode => this.issue(who.pid, mode)), ...this.standing() }
  }

  items(run: string, seed: number): Item[] {
    const rand = seeded(seed), [mound, ...pool] = this.spots, firstSilver = KINDS[0].count
    return settle(run, KINDS.flatMap((k, kind) => Array.from({ length: k.count }, () => kind)).map((kind, id) => {
      const [x, z] = id === firstSilver ? mound : pool.splice(Math.floor(rand() * pool.length), 1)[0]
      return { id, x, z, kind }
    }))
  }

  private issue(pid: string, mode: string): Ticket {
    const run = randomBytes(12).toString('base64url'), seed = randomInt(2 ** 31)
    this.store.open(run, pid, mode, this.now(), seed, this.map)
    return { t: 'ticket', run, mode, hidden: mode === 'hunt' ? seal(run, this.items(run, seed)) : {} }
  }

  private start(m: Extract<Ask, { t: 'start' }>): Answer {
    const pid = typeof m.token === 'string' ? this.store.who(m.token) : null
    if (!pid) return nope('닉네임을 다시 등록해 주세요.')
    if (!MODES.includes(m.mode)) return nope('없는 코스예요.')
    if (this.closed) return nope('대회가 끝났어요. 순위가 확정됐습니다.')
    return this.issue(pid, m.mode)
  }

  private finish(m: Extract<Ask, { t: 'finish' }>): Answer {
    const pid = typeof m.token === 'string' ? this.store.who(m.token) : null, t = typeof m.run === 'string' ? this.store.ticket(m.run) : null, now = this.now()
    if (!pid || !t || t.pid !== pid) return nope('시작 기록이 없는 판이에요.')
    const reply = (r: { ms: number; score: number; found: number; saved: boolean; held: boolean }): Answer =>
      ({ t: 'result', run: t.run, mode: t.mode, ...r, best: this.store.best(pid)[t.mode] ?? 0, rank: this.store.rank(pid, t.mode), next: this.closed ? [] : [this.issue(pid, t.mode)], ...this.standing() })
    if (t.result) return reply(JSON.parse(t.result))
    if (t.map !== this.map) return nope('지도가 새로 바뀌어서 이 기록은 넣을 수 없어요. 새로 고친 뒤 다시 달려 주세요.')
    if (typeof m.trace !== 'string') return nope('기록이 비어 있어요.')
    const refuse = (why: string) => { this.refused.add(t.run); return nope(why) }
    if (m.trace.length > MAX_TRACE) return refuse('기록이 너무 길어서 받을 수 없어요.')
    if (this.refused.has(t.run)) return nope('이미 확인이 끝난 판이에요.')
    const wrongTime = '시간이 맞지 않아 기록으로 넣지 못했어요.', longest = Math.min(MAX_RUN_MS, now - t.issuedAt + CLOCK_SLACK_MS)
    const run = new Run(t.mode, t.mode === 'hunt' ? this.items(t.run, t.seed) : [])
    const samples = readTrace(m.trace, run.stops[0])
    if (samples.length > MAX_SAMPLES) return refuse('기록이 너무 길어서 받을 수 없어요.')
    for (const [ms, x, z] of samples) {
      if (ms > longest) return refuse(wrongTime)
      const through = throughThinWall([run.x, run.z], [x, z]), bad = run.step(ms, x, z).find(e => e.t === 'cheat')
      if (bad || through) return refuse('움직임이 맞지 않아 기록으로 넣지 못했어요.')
      if (run.done) break
    }
    if (!run.done) return refuse('끝까지 달린 기록이 아니에요.')
    const inTime = now <= this.deadline, inGrace = !inTime && now <= this.deadline + GRACE_MS, endsInTime = (from: number) => from + run.ms <= this.deadline
    const proven = t.goAt !== null && t.heardAt !== null && t.heardAt - t.goAt <= PROMPT_MS && endsInTime(t.goAt), possible = endsInTime(Math.max(t.issuedAt, t.goAt === null ? 0 : t.goAt - SIGNAL_DOUBT_MS))
    const result = { ms: run.ms, score: t.mode === 'hunt' ? run.score : coursePoints(t.mode, run.ms), found: run.found, saved: inTime || (inGrace && proven), held: inGrace && !proven && possible }
    this.store.close(t, result.ms, result.score, now, t.goAt === null ? null : now - t.goAt - run.ms, result.saved, JSON.stringify(result), m.trace)
    if (result.saved) { this.boards = this.store.boards(); this.readAt = now }
    return reply(result)
  }
}
