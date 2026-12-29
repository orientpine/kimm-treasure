import { campus, type Pt } from '../shared/campus'
import { coursePoints, digest, KINDS, MAP } from '../shared/rules'
import { readTrace, Run, seal, settle, type Item } from '../shared/run'
import type { Judge } from './game'
import type { Ticket } from './store'
import { throughThinWall } from './thin'

const MAX_SAMPLES = 9000
const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

/** Treasure hunt and foot races: judged by walking the footprints again. */
export class Hunt implements Judge {
  readonly modes = ['hunt', ...campus.courses.map(c => c.id)]
  readonly map = MAP
  readonly key: string
  constructor(private spots: Pt[]) { this.key = digest(MAP + JSON.stringify(spots)) }

  items(run: string, seed: number): Item[] {
    const rand = seeded(seed), [mound, ...pool] = this.spots, firstSilver = KINDS[0].count
    return settle(run, KINDS.flatMap((k, kind) => Array.from({ length: k.count }, () => kind)).map((kind, id) => {
      const [x, z] = id === firstSilver ? mound : pool.splice(Math.floor(rand() * pool.length), 1)[0]
      return { id, x, z, kind }
    }))
  }

  hidden(run: string, mode: string, seed: number) { return mode === 'hunt' ? seal(run, this.items(run, seed)) : {} }

  check(t: Ticket, trace: string, longest: number) {
    const run = new Run(t.mode, t.mode === 'hunt' ? this.items(t.run, t.seed) : []), samples = readTrace(trace, run.stops[0])
    if (samples.length > MAX_SAMPLES) return '기록이 너무 길어서 받을 수 없어요.'
    for (const [ms, x, z] of samples) {
      if (ms > longest) return '시간이 맞지 않아 기록으로 넣지 못했어요.'
      const through = throughThinWall([run.x, run.z], [x, z]), bad = run.step(ms, x, z).find(e => e.t === 'cheat')
      if (bad || through) return '움직임이 맞지 않아 기록으로 넣지 못했어요.'
      if (run.done) break
    }
    if (!run.done) return '끝까지 달린 기록이 아니에요.'
    return { ms: run.ms, score: t.mode === 'hunt' ? run.score : coursePoints(t.mode, run.ms), found: run.found }
  }
}
