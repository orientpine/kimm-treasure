import { MAX_RUN_MS } from '../shared/rules'
import { TICK } from '../shared/kart'
import { msOf, pathOf, readTape, rerun, RULES, sameHand } from '../shared/tape'
import { track, tracks } from '../shared/tracks'
import type { Judge } from './game'
import type { Ticket } from './store'

const MOST = MAX_RUN_MS / 1000 / TICK

/** Time trials: judged by driving the same course again with the same buttons. */
export class Laps implements Judge {
  readonly modes = tracks.map(t => t.id)
  readonly map = RULES
  readonly key = RULES
  hidden() { return {} }
  ghost(mode: string, trace: string) { return pathOf(track(mode), readTape(trace, MOST)!) }
  copied(trace: string, other: string) { return sameHand(trace, other) }
  check(t: Ticket, trace: string, longest: number) {
    const tape = readTape(trace, MOST)
    if (!tape) return '기록을 읽을 수 없어요.'
    const ticks = rerun(track(t.mode), tape)
    if (!ticks) return '끝까지 달린 기록이 아니에요.'
    return msOf(ticks) > longest ? '시간이 맞지 않아 기록으로 넣지 못했어요.' : { ms: msOf(ticks), score: 0, found: 0 }
  }
}
