import { DEADLINE, MAX_AGO_MS, type Row, type Standing, type Ticket } from '../../shared/rules'
import { RULES } from '../../shared/tape'
import { ask, keep, newToken, nick, sendKept, signalStart, token, unsent } from '../net'

const $ = (id: string) => document.getElementById(id)!
export const secs = (ms: number) => { const m = Math.floor(ms / 60_000); return `${m}:${((ms % 60_000) / 1000).toFixed(2).padStart(5, '0')}` }
export type Outcome = { ms: number; rank: number; best: boolean; held: boolean; saved: boolean }

/** Everything about time trials that needs the server: tickets, records waiting on the phone, boards and ghosts. */
export class Records {
  private tickets = new Map<string, Ticket>()
  private boards: Standing['boards'] = {}; private skew = 0; private phase: Standing['phase'] = 'open'; private waiting = 0
  private tab = 'total'; private joined = ''; private asked = ''
  private hear = new Map<string, (o: Outcome | string) => void>()
  stale = false

  constructor(private tabs: [string, string][], private outdated: () => void) { this.show() }

  private take(s: Standing) {
    if (s.map !== RULES) { this.stale = true; this.outdated(); return false }
    this.boards = s.boards; this.skew = s.now - Date.now(); this.phase = s.phase; this.waiting = s.waiting; this.show()
    return true
  }
  get closed() { return this.phase !== 'open' || Date.now() + this.skew >= DEADLINE }
  get known() { return this.joined !== '' }

  /** Gets a nickname on the boards. Returns why not, or ''. */
  async join(name: string) {
    if (name === this.asked) return ''
    if (!token.get()) token.set(newToken())
    const a = await ask({ t: 'join', nick: name, token: token.get() }, 12_000).catch(() => null)
    if (!a) return '서버와 연결이 안 돼요. 기록은 이 기기에만 남아요.'
    if (a.t === 'nope') return a.why
    if (a.t !== 'welcome' || !this.take(a)) return ''
    this.joined = a.nick; this.asked = name; nick.set(a.nick)
    $('mycode').hidden = false; $('mycode').replaceChildren('상품 확인 코드 ', Object.assign(document.createElement('b'), { textContent: a.code }), ' 1등이면 이 코드로 본인을 확인해요. 적어 두고 남에게 보여 주지 마세요.')
    for (const t of a.next) this.tickets.set(t.mode, t)
    this.show(); void this.flush()
    return ''
  }
  async poll() { const a = await ask({ t: 'boards' }, 5000).catch(() => null); if (a?.t === 'boards') this.take(a); if (unsent()) void this.flush() }

  /** A ticket for this start, or null for a run that stays off the boards. */
  start(name: string, mode: string, startsAt: number) {
    if (!this.joined || name !== this.asked && name !== this.joined || this.closed || this.stale) return null
    const t = this.tickets.get(mode)
    if (!t) { void this.refill(mode); return null }
    this.tickets.delete(mode); void this.refill(mode)
    setTimeout(() => { if (performance.now() - startsAt < MAX_AGO_MS) void signalStart(t.run, startsAt) }, Math.max(0, startsAt - performance.now()))
    return t.run
  }
  private async refill(mode: string) { const a = await ask({ t: 'start', token: token.get(), mode }, 60_000).catch(() => null); if (a?.t === 'ticket' && !this.tickets.has(mode)) this.tickets.set(mode, a) }

  finish(run: string, mode: string, trace: string, ms: number, told: (o: Outcome | string) => void) {
    this.hear.set(run, told); keep({ run, trace, mode, worth: -ms }); void this.flush()
  }
  private async flush() {
    const failed = await sendKept(r => { this.take(r); this.tell(r.run, { ms: r.ms, rank: r.rank, best: r.saved && r.best === r.ms, held: r.held, saved: r.saved }); if (!this.stale) for (const t of r.next) if (!this.tickets.has(t.mode)) this.tickets.set(t.mode, t) }, (run, why) => this.tell(run, why))
    // whatever is still here has not been answered; saying so once is enough
    if (failed) for (const run of [...this.hear.keys()]) this.tell(run, '')
  }
  private tell(run: string, o: Outcome | string) { const f = this.hear.get(run); this.hear.delete(run); f?.(o) }
  async ghost(mode: string, who: 'top' | 'above') { const a = await ask({ t: 'ghost', mode, who, token: token.get() }, 6000).catch(() => null); return a?.t === 'ghost' ? a : null }

  private show() {
    $('tabs').replaceChildren(...this.tabs.map(([id, name]) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name }); b.setAttribute('aria-pressed', String(id === this.tab)); b.onclick = () => { this.tab = id; this.show() }; return b }))
    const rows: Row[] = this.boards[this.tab] ?? []
    $('board').replaceChildren(...(rows.length ? rows.map((r, i) => { const li = document.createElement('li'); if (r.nick === this.joined) li.className = 'me'; li.append(`${i + 1}위 `, Object.assign(document.createElement('b'), { textContent: r.nick }), Object.assign(document.createElement('span'), { textContent: secs(r.ms ?? 0) })); return li }) : [Object.assign(document.createElement('li'), { textContent: this.tab === 'total' ? '두 코스를 모두 달린 사람이 아직 없어요.' : '아직 기록이 없어요.' })]))
    const left = DEADLINE - Date.now() - this.skew, d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24
    $('due').textContent = this.phase === 'final' ? (this.waiting ? '대회가 끝났어요. 확인 중인 기록이 있어요.' : '대회가 끝났어요.') : this.closed ? '마감됐어요. 늦게 오는 기록을 0시 9분까지 모아요.' : `1월 3일 23:59 마감(${d ? `${d}일 ` : ''}${h}시간 남음). 총 순위는 두 코스 최고 기록의 합이에요.`
  }
}
