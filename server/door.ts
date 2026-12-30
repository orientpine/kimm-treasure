import type { ServerWebSocket } from 'bun'
import type { Answer, Ask } from '../shared/rules'
import type { Game } from './game'

/** A phone that vanished mid-goodbye must not keep one of the tunnel's few places. */
const LINGER_MS = 1000
/** A connection that asks nothing for this long gives its place to someone who will. A weak phone may need nine seconds to upload a run. */
const QUIET_MS = Number(process.env.QUIET_MS ?? 11_000)
export const MAX_BYTES = 192 * 1024
/** Requests one address may make: a whole lecture hall can sit behind one, so the burst is generous. */
const BURST = 400
const PER_SECOND = 40

export type Asker = { from: string; asked: number; quiet?: Timer }

/** Lets people ask the game one question per connection, and nobody too many. */
export class Door {
  private buckets = new Map<string, { left: number; at: number }>()
  /** heard: takes reports about how smoothly the trial runs; without it they are let go. */
  constructor(private game: Game, private heard?: (load: unknown) => void) {
    setInterval(() => { for (const [k, b] of this.buckets) if (Date.now() - b.at > 400_000) this.buckets.delete(k) }, 60_000)
  }
  allow(who: string, burst = BURST, perSecond = PER_SECOND) {
    const now = Date.now(), b = this.buckets.get(who) ?? { left: burst, at: now }
    b.left = Math.min(burst, b.left + ((now - b.at) / 1000) * perSecond)
    b.at = now
    this.buckets.set(who, b)
    if (b.left < 1) return false
    b.left--
    return true
  }
  /** Joining makes a lasting nickname, so it has a tighter limit that still lets a whole hall in at once. */
  private mayJoin(from: string) { return this.allow(`join ${from}`, 300, 1) }

  open(ws: ServerWebSocket<Asker>) { ws.data.quiet = setTimeout(() => ws.terminate(), QUIET_MS) }
  message(ws: ServerWebSocket<Asker>, raw: string | Buffer) {
    clearTimeout(ws.data.quiet)
    if (++ws.data.asked > 1) return ws.close(1008, 'one question')
    let ask: Ask
    try { ask = JSON.parse(String(raw)) } catch { return ws.close(1007, 'json') }
    if (ask?.t === 'perf') { if (this.allow(`perf ${ws.data.from}`, 60, 0.5)) try { this.heard?.(ask.load) } catch (e) { console.error('report not kept', String(e).slice(0, 300)) } ws.send('{"t":"ok"}'); return ws.close(1000) }
    let answer: Answer
    // one strange question must not cost everyone else the server
    try { answer = (ask?.t === 'join' || ask?.t === 'link') && !this.mayJoin(ws.data.from) ? { t: 'nope', why: '들어오는 사람이 너무 많아요. 1분 뒤 다시 눌러 주세요.' } : this.game.answer(ask) } catch (e) { console.error('question failed', String((e as Error)?.stack ?? e).slice(0, 600)); return ws.close(1011, 'error') }
    ws.send(JSON.stringify(answer), true)
    ws.close(1000)
    setTimeout(() => ws.terminate(), LINGER_MS)
  }
  close(ws: ServerWebSocket<Asker>) { clearTimeout(ws.data.quiet) }
}
