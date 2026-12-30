import { MAX_RUN_MS } from '../shared/rules'
import { TICK } from '../shared/kart'
import { movesOf, msOf, pathOf, readRun, rerun, RULES, sameHand } from '../shared/tape'
import { COURSE } from '../shared/course'
import type { Judge } from './game'
import type { Kept, Ticket } from './store'

const MOST = MAX_RUN_MS / 1000 / TICK

/** Time trials: judged by driving the same course again with the same buttons. */
export class Laps implements Judge {
  readonly modes = [COURSE.id]
  readonly map = RULES
  readonly key = RULES
  readonly taken = ' 내 것이면 아래 이어 쓰기에 확인 코드를 넣어 주세요.'
  hidden() { return {} }
  private paths = new Map<string, string>()
  ghost(_mode: string, run: string, trace: string) {
    let p = this.paths.get(run)
    if (this.paths.size > 200) this.paths.clear()
    if (p === undefined) this.paths.set(run, p = pathOf(readRun(trace, MOST)!))
    return p
  }
  /** Reading a stored tape is the slow part, and everybody else waits meanwhile, so what was read once is kept. */
  private read = new Map<string, Uint32Array>()
  copied(trace: string, others: Kept[]) {
    const mine = movesOf(trace)
    const found = others.find(o => { let m = this.read.get(o.run); if (!m) this.read.set(o.run, m = movesOf(o.trace())); return sameHand(mine, m) })
    for (const old of this.read.keys()) { if (this.read.size <= 4000) break; this.read.delete(old) }
    return found?.run ?? null
  }
  check(_t: Ticket, trace: string, longest: number) {
    const run = readRun(trace, MOST)
    if (!run) return '기록을 읽을 수 없어요. 10분이 넘는 판은 넣지 않아요.'
    const late = '시간이 맞지 않아 기록으로 넣지 못했어요.'
    // an honest tape ends at the finish, so one that is too long need not be driven at all
    if (msOf(run.tape.length) > longest) return late
    const ticks = rerun(run)
    if (!ticks) return '끝까지 달린 기록이 아니에요.'
    return msOf(ticks) > longest ? late : { ms: msOf(ticks), score: 0, found: 0, kind: run.kind }
  }
}
