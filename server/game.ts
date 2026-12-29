import { randomBytes, randomInt } from 'node:crypto'
import type { Pt } from '../shared/campus'
import { cleanNick, COUNTDOWN_MS, course, coursePoints, GRACE_MS, KINDS, type Answer, type Ask, type Boards, type Standing } from '../shared/rules'
import { readTrace, Run, seal, settle, type Item } from '../shared/run'
import type { Store } from './store'

const CLOCK_SLACK_MS = 300
const START_GAP_MS = 900
const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const nope = (why: string, retry = false): Answer => ({ t: 'nope', why, retry })

export class Game {
  private boards: Boards
  private lastStart = new Map<string, number>()

  constructor(private store: Store, private spots: Pt[], readonly deadline: number, private now: () => number = Date.now) {
    this.boards = store.boards()
  }

  standing(): Standing {
    const now = this.now()
    return { boards: this.boards, phase: now < this.deadline ? 'open' : now < this.deadline + GRACE_MS ? 'settling' : 'final', now }
  }

  answer(m: Ask): Answer {
    switch (m?.t) {
      case 'boards': return { t: 'boards', ...this.standing() }
      case 'join': return this.join(m)
      case 'start': return this.start(m)
      case 'pass': if (typeof m.run === 'string' && Number.isInteger(m.i)) this.store.pass(m.run, m.i, this.now()); return { t: 'ok' }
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
    return { t: 'welcome', nick: name.nick, token: who.token, code: who.code, best: this.store.best(who.pid), ...this.standing() }
  }

  items(run: string, seed: number): Item[] {
    const rand = seeded(seed), pool = [...this.spots]
    return settle(run, KINDS.flatMap((k, kind) => Array.from({ length: k.count }, () => kind)).map((kind, id) => {
      const [[x, z]] = pool.splice(Math.floor(rand() * pool.length), 1)
      return { id, x, z, kind }
    }))
  }

  private start(m: Extract<Ask, { t: 'start' }>): Answer {
    const pid = typeof m.token === 'string' ? this.store.who(m.token) : null, now = this.now()
    if (!pid) return nope('닉네임을 다시 등록해 주세요.')
    if (m.mode !== 'hunt' && !course(m.mode)) return nope('없는 코스예요.')
    if (now >= this.deadline) return nope('대회가 끝났어요. 순위가 확정됐습니다.')
    if (now - (this.lastStart.get(pid) ?? 0) < START_GAP_MS) return nope('잠깐만요.', true)
    this.lastStart.set(pid, now)
    const run = randomBytes(12).toString('base64url'), seed = randomInt(2 ** 31)
    this.store.open(run, pid, m.mode, now + COUNTDOWN_MS, seed)
    return { t: 'ticket', run, mode: m.mode, wait: COUNTDOWN_MS, hidden: m.mode === 'hunt' ? seal(run, this.items(run, seed)) : {} }
  }

  private finish(m: Extract<Ask, { t: 'finish' }>): Answer {
    const pid = typeof m.token === 'string' ? this.store.who(m.token) : null, t = typeof m.run === 'string' ? this.store.ticket(m.run) : null, now = this.now()
    if (!pid || !t || t.pid !== pid) return nope('시작 기록이 없는 판이에요.')
    const reply = (r: { ms: number; score: number; found: number; saved: boolean }): Answer =>
      ({ t: 'result', run: t.run, mode: t.mode, ...r, best: this.store.best(pid)[t.mode] ?? 0, rank: this.store.rank(pid, t.mode), ...this.standing() })
    if (t.result) return reply(JSON.parse(t.result))
    if (typeof m.trace !== 'string') return nope('기록이 비어 있어요.')
    const run = new Run(t.mode, t.mode === 'hunt' ? this.items(t.run, t.seed) : [])
    for (const [ms, x, z] of readTrace(m.trace, run.stops[0])) {
      const bad = run.step(ms, x, z).find(e => e.t === 'cheat')
      if (bad) return nope('움직임이 맞지 않아 기록으로 넣지 못했어요.')
      if (run.done) break
    }
    if (!run.done) return nope('끝까지 달린 기록이 아니에요.')
    const elapsed = now - t.goAt
    if (run.ms > elapsed + CLOCK_SLACK_MS) return nope('시간이 맞지 않아 기록으로 넣지 못했어요.')
    const result = { ms: run.ms, score: t.mode === 'hunt' ? run.score : coursePoints(t.mode, run.ms), found: run.found, saved: t.goAt + run.ms <= this.deadline && now <= this.deadline + GRACE_MS }
    this.store.close(t, result.ms, result.score, now, Math.round(elapsed - run.ms), result.saved, JSON.stringify(result))
    if (result.saved) this.boards = this.store.boards()
    return reply(result)
  }
}
