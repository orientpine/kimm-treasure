import { randomBytes, randomInt } from 'node:crypto'
import { cleanNick, GRACE_MS, MAX_AGO_MS, MAX_RUN_MS, MAX_TRACE, type Answer, type Ask, type Boards, type Sealed, type Standing, type Ticket } from '../shared/rules'
import type { Kept, Store, Ticket as Issued } from './store'

const CLOCK_SLACK_MS = 300
/** A start signal is dated by its arrival, so a slow one makes the run look later than it was. Up to the longest a phone waits for an answer, that is doubt and not proof of being late. */
const SIGNAL_DOUBT_MS = 9000
/** The phone itself says how long ago it started. Beyond a normal wait that is only a claim, so a late run resting on it is held. */
const PROMPT_MS = 15_000
/** Held runs are approved by another process, so the boards are read again this often. */
const BOARDS_MS = 5000
const nope = (why: string): Answer => ({ t: 'nope', why })

/** What makes one contest different from another: its modes, and how a run is checked. */
export type Judge = {
  readonly modes: string[]
  /** Names the rules a page must share, and everything a ticket depends on, secrets included. */
  readonly map: string; readonly key: string
  hidden: (run: string, mode: string, seed: number) => Sealed
  /** The result, or why it does not count. longest: more time than this cannot have passed. */
  /** Turns a stored run into something to race against that cannot be handed in again. Contests without ghosts leave it out. */
  ghost?: (mode: string, run: string, trace: string) => string
  /** What to add when a nickname is taken. */
  taken?: string
  /** The run of another player that this one is as good as the same as, or null. */
  copied?: (trace: string, others: Kept[]) => string | null
  check: (t: Issued, trace: string, longest: number) => { ms: number; score: number; found: number; kind?: number } | string
}

export class Game {
  private boards: Boards
  private readAt: number
  private waiting: number
  /** One refusal settles a ticket: the same trace can never pass later. */
  private refused = new Set<string>()

  constructor(private store: Store, private judge: Judge, readonly deadline: number, private now: () => number = Date.now) {
    this.boards = store.boards()
    this.waiting = store.held().length
    this.readAt = now()
  }

  private get closed() { return this.now() >= this.deadline }

  standing(): Standing {
    const now = this.now()
    if (now - this.readAt >= BOARDS_MS) { this.boards = this.store.boards(); this.waiting = this.store.held().length; this.readAt = now }
    return { map: this.judge.map, waiting: this.waiting, boards: this.boards, phase: now < this.deadline ? 'open' : now < this.deadline + GRACE_MS ? 'settling' : 'final', now }
  }

  answer(m: Ask): Answer {
    switch (m?.t) {
      case 'boards': return { t: 'boards', ...this.standing() }
      case 'join': return this.join(m)
      case 'link': return this.link(m)
      case 'start': return this.start(m)
      case 'go': if (typeof m.run === 'string' && Number.isFinite(m.ago) && m.ago <= MAX_AGO_MS && !this.closed) this.store.go(m.run, this.now() - Math.max(0, m.ago), this.now()); return { t: 'ok' }
      case 'finish': return this.finish(m)
      case 'ghost': return this.ghost(m)
      default: return nope('알 수 없는 요청이에요.')
    }
  }

  private join(m: Extract<Ask, { t: 'join' }>): Answer {
    const old = m.again === true && typeof m.token === 'string' ? this.store.nickOf(m.token) : null
    // a page that merely opens does not sign anybody up: a player who was erased stays erased until they press start themselves
    if (m.again === true && old === null) return nope('닉네임을 다시 등록해 주세요.')
    const name = old === null ? cleanNick(m.nick) : { ok: true as const, nick: old }
    if (!name.ok) return nope(name.why)
    const who = this.store.enter(name.nick, typeof m.token === 'string' ? m.token : '', this.now())
    if (!who) return nope(`이미 누가 쓰는 닉네임이에요.${this.judge.taken ?? ''}`)
    this.boards = this.store.boards()
    return { t: 'welcome', nick: name.nick, token: who.token, code: who.code, best: this.store.best(who.pid), next: this.closed ? [] : this.judge.modes.map(mode => this.issue(who.pid, mode)), ...this.standing() }
  }

  private link(m: Extract<Ask, { t: 'link' }>): Answer {
    if (typeof m.code !== 'string' || m.code.length > 20 || typeof m.token !== 'string' || !/^[\w-]{24}$/.test(m.token)) return nope('확인 코드 8글자를 적어 주세요.')
    const p = this.store.link(m.code, m.token)
    return p ? this.join({ t: 'join', nick: p.nick, token: m.token }) : nope('그 확인 코드를 쓰는 사람이 없어요.')
  }

  private issue(pid: string, mode: string): Ticket {
    const run = randomBytes(12).toString('base64url'), seed = randomInt(2 ** 31)
    this.store.open(run, pid, mode, this.now(), seed, this.judge.key)
    return { t: 'ticket', run, mode, hidden: this.judge.hidden(run, mode, seed) }
  }

  private start(m: Extract<Ask, { t: 'start' }>): Answer {
    const pid = typeof m.token === 'string' ? this.store.who(m.token) : null
    if (!pid) return nope('닉네임을 다시 등록해 주세요.')
    if (!this.judge.modes.includes(m.mode)) return nope('없는 코스예요.')
    if (this.closed) return nope('대회가 끝났어요. 순위가 확정됐습니다.')
    return this.issue(pid, m.mode)
  }

  private ghost(m: Extract<Ask, { t: 'ghost' }>): Answer {
    const pid = typeof m.token === 'string' ? this.store.who(m.token) : null, draw = this.judge.ghost, g = draw && this.judge.modes.includes(m.mode) ? this.store.ghost(m.mode, pid, m.who) : null
    return draw && g ? { t: 'ghost', nick: g.nick, ms: g.ms, path: draw.call(this.judge, m.mode, g.run, g.trace) } : nope('아직 겨룰 기록이 없어요.')
  }

  private finish(m: Extract<Ask, { t: 'finish' }>): Answer {
    const pid = typeof m.token === 'string' ? this.store.who(m.token) : null, t = typeof m.run === 'string' ? this.store.ticket(m.run) : null, now = this.now()
    if (!pid || !t || t.pid !== pid) return nope('시작 기록이 없는 판이에요.')
    const reply = ({ alike, ...r }: { ms: number; score: number; found: number; saved: boolean; held: boolean; alike?: string }): Answer =>
      ({ t: 'result', run: t.run, mode: t.mode, ...r, ...(alike ? { alike: true } : {}), best: this.store.best(pid)[t.mode] ?? 0, rank: this.store.rank(pid, t.mode), next: this.closed ? [] : [this.issue(pid, t.mode)], ...this.standing() })
    if (t.result) return reply(JSON.parse(t.result))
    if (t.map !== this.judge.key) return nope('지도가 새로 바뀌어서 이 기록은 넣을 수 없어요. 새로 고친 뒤 다시 달려 주세요.')
    if (typeof m.trace !== 'string') return nope('기록이 비어 있어요.')
    const refuse = (why: string) => { this.refused.add(t.run); return nope(why) }
    if (m.trace.length > MAX_TRACE) return refuse('기록이 너무 길어서 받을 수 없어요.')
    if (this.refused.has(t.run)) return nope('이미 확인이 끝난 판이에요.')
    const run = this.judge.check(t, m.trace, Math.min(MAX_RUN_MS, now - t.issuedAt + CLOCK_SLACK_MS))
    if (typeof run === 'string') return refuse(run)
    const alike = this.judge.copied?.(m.trace, this.store.others(t.mode, pid)) ?? null
    const inTime = now <= this.deadline, inGrace = !inTime && now <= this.deadline + GRACE_MS, endsInTime = (from: number) => from + run.ms <= this.deadline
    const proven = t.goAt !== null && t.heardAt !== null && t.heardAt - t.goAt <= PROMPT_MS && endsInTime(t.goAt), possible = endsInTime(Math.max(t.issuedAt, t.goAt === null ? 0 : t.goAt - SIGNAL_DOUBT_MS))
    const counts = inTime || (inGrace && proven)
    // two people hardly ever drive the same, but it is a person who says so, not this server
    const result = { ...run, saved: counts && !alike, held: (inGrace && !proven && possible) || (counts && !!alike), ...(alike ? { alike } : {}) }
    this.store.close(t, result.ms, result.score, now, t.goAt === null ? null : now - t.goAt - run.ms, result.saved, JSON.stringify(result), m.trace)
    if (result.saved) { this.boards = this.store.boards(); this.readAt = now }
    // as it was stored: of many runs like someone else's only the best few still wait
    return reply(JSON.parse(this.store.ticket(t.run)!.result!))
  }
}
