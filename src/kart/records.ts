import { DEADLINE, MAX_AGO_MS, type Row, type Standing, type Ticket, type Welcome } from '../../shared/rules'
import { MACHINES } from '../../shared/machines'
import { RULES } from '../../shared/tape'
import { ask, keep, newToken, nick, sendKept, signalStart, slot, token, unsent } from '../net'

/** The prize code is kept here too, because a browser linked by code cannot work it out from its own token. */
const code = slot('code')
/** Everyone this browser raced as before a code was typed, so nobody loses the code that proves a win. */
type Before = { nick: string; code: string }
const earlier = slot('codes-before'), before = (): Before[] => { try { return JSON.parse(earlier.get() || '[]') } catch { return [] } }
const spaced = (c: string) => c.replace(/^(.{4})/, '$1 '), plain = (typed: string) => typed.replace(/\s/g, '').toUpperCase()

const $ = (id: string) => document.getElementById(id)!
export const secs = (ms: number) => { const m = Math.floor(ms / 60_000); return `${m}:${((ms % 60_000) / 1000).toFixed(2).padStart(5, '0')}` }
export type Outcome = { ms: number; rank: number; best: boolean; held: boolean; saved: boolean }

export const OFFLINE = '서버와 연결이 안 돼요. 신호를 확인하고 조금 뒤 다시 눌러 주세요.'

/** Everything about time trials that needs the server: tickets, records waiting on the phone, boards and ghosts. */
export class Records {
  /** Each with the token it was given to: another tab may have gone on as someone else since, and the server takes a run only from the one its ticket belongs to. */
  private tickets = new Map<string, Ticket & { who: string }>()
  private boards: Standing['boards'] = {}; private skew = 0; private phase: Standing['phase'] = 'open'; private waiting = 0
  /** Who the run on the road belongs to, whatever code is typed before it ends. */
  private driver = ''
  /** The token this tab goes by; another tab may have put someone else's into the drawer they share. */
  private me = ''
  private joined = ''; private asked = ''
  private hear = new Map<string, (o: Outcome | string) => void>()
  stale = false
  /** Whether a board has ever arrived, and whether the last try for one failed: an unknown board is not an empty one. */
  private heard = false; private missed = false

  constructor(private mode: string, private outdated: () => void) { this.show() }

  private take(s: Standing) {
    if (s.map !== RULES) { this.stale = true; this.outdated(); return false }
    this.heard = true; this.boards = s.boards; this.skew = s.now - Date.now(); this.phase = s.phase; this.waiting = s.waiting; this.show()
    return true
  }
  get closed() { return this.phase !== 'open' || Date.now() + this.skew >= DEADLINE }
  get name() { return this.joined }
  /** Whether the server has taken this nickname, so that a run under it can count. */
  knows(name: string) { return !!this.joined && (name === this.asked || name === this.joined) }
  /** Seconds between my best and the next one above it, or '' at the top, off the board or level with it. */
  get ahead() { const rows = this.boards[this.mode] ?? [], i = rows.findIndex(r => r.nick === this.joined), s = i > 0 ? ((rows[i].ms ?? 0) - (rows[i - 1].ms ?? 0)) / 1000 : 0; return s > 0 ? s.toFixed(2) : '' }

  /** Gets a nickname on the boards. again: only picks up where this browser was, under whatever name that player has now. Returns why not, or ''. */
  async join(name: string, again = false) {
    if (name === this.asked) return ''
    if (!token.get()) token.set(newToken())
    const who = token.get(), a = await ask({ t: 'join', nick: name, token: who, ...(again ? { again } : {}) }, 12_000).catch(() => null)
    // someone else since, by a code typed meanwhile: this answer is about the one before
    if (who !== token.get()) return ''
    if (!a) return OFFLINE
    if (a.t === 'nope') return a.why
    if (a.t !== 'welcome' || !this.take(a)) return ''
    this.enter(a, again ? a.nick : name)
    return ''
  }
  /** Who would be left behind by typing this code, or null when nobody is. */
  leaving(typed: string): Before | null { return code.get() && code.get() !== plain(typed) ? { nick: this.joined || nick.get(), code: spaced(code.get()) } : null }
  /** Goes on as the player who has this code. Returns why not, or ''. */
  async link(typed: string) {
    const fresh = newToken(), a = await ask({ t: 'link', code: typed, token: fresh }, 12_000).catch(() => null)
    if (!a) return '서버와 연결이 안 돼요. 잠시 뒤 다시 해 주세요.'
    if (a.t === 'nope') return a.why
    if (a.t !== 'welcome' || !this.take(a)) return '새 판이 나왔어요. 새로 고친 뒤 다시 해 주세요.'
    const old = code.get(), now = plain(typed)
    if (old && old !== now) earlier.set(JSON.stringify([{ nick: this.joined || nick.get(), code: old }, ...before().filter(b => b.code !== old)]))
    token.set(fresh); code.set(now); this.tickets.clear()
    this.enter(a, a.nick)
    return ''
  }
  private enter(a: Welcome, name: string) {
    this.joined = a.nick; this.asked = name; this.me = token.get(); nick.set(a.nick)
    if (a.code) code.set(a.code)
    $('mycode').hidden = false; $('mycode').querySelector('b')!.textContent = spaced(code.get())
    const was = before().filter(b => b.code !== code.get())
    $('before').hidden = !was.length; $('before').textContent = `전에 쓰던 코드: ${was.map(b => `${b.nick} ${spaced(b.code)}`).join(', ')}`
    for (const t of a.next) this.tickets.set(t.mode, { ...t, who: this.me })
    this.show(); void this.flush()
  }
  async poll() { const a = await ask({ t: 'boards' }, 5000).catch(() => null); if (a?.t === 'boards') this.take(a); else { this.missed = true; this.show() } if (unsent()) void this.flush() }

  /** A ticket for this start, or null for a run that stays off the boards. */
  start(name: string, mode: string, startsAt: number) {
    if (!this.knows(name) || this.closed || this.stale) return null
    const t = this.tickets.get(mode)
    if (!t) { void this.refill(mode); return null }
    this.tickets.delete(mode); void this.refill(mode); this.driver = t.who
    setTimeout(() => { if (performance.now() - startsAt < MAX_AGO_MS) void signalStart(t.run, startsAt) }, Math.max(0, startsAt - performance.now()))
    return t.run
  }
  private async refill(mode: string) { const who = this.me, a = await ask({ t: 'start', token: who, mode }, 60_000).catch(() => null); if (a?.t === 'ticket' && who === this.me && !this.tickets.has(mode)) this.tickets.set(mode, { ...a, who }) }

  finish(run: string, mode: string, trace: string, ms: number, told: (o: Outcome | string) => void) {
    this.hear.set(run, told); keep({ run, trace, mode, worth: -ms, token: this.driver }); void this.flush()
  }
  private async flush() {
    const failed = await sendKept((r, mine) => { this.take(r); this.tell(r.run, { ms: r.ms, rank: r.rank, best: r.saved && r.best === r.ms, held: r.held, saved: r.saved }); if (!this.stale && mine && this.me === token.get()) for (const t of r.next) if (!this.tickets.has(t.mode)) this.tickets.set(t.mode, { ...t, who: this.me }) }, (run, why) => this.tell(run, why))
    // whatever is still here has not been answered; saying so once is enough
    if (failed) for (const run of [...this.hear.keys()]) this.tell(run, '')
  }
  private tell(run: string, o: Outcome | string) { const f = this.hear.get(run); this.hear.delete(run); f?.(o) }
  async ghost(mode: string, who: 'top' | 'above') { const a = await ask({ t: 'ghost', mode, who, token: token.get() }, 6000).catch(() => null); return a?.t === 'ghost' ? a : null }

  private show() {
    const rows: Row[] = this.boards[this.mode] ?? []
    $('board').replaceChildren(...(rows.length ? rows.map((r, i) => { const li = document.createElement('li'); if (r.nick === this.joined) li.className = 'me'; li.append(`${i + 1}위 `, Object.assign(document.createElement('b'), { textContent: r.nick }), Object.assign(document.createElement('small'), { textContent: MACHINES[r.kind ?? -1]?.name ?? '' }), Object.assign(document.createElement('span'), { textContent: secs(r.ms ?? 0) })); return li }) : [Object.assign(document.createElement('li'), { textContent: this.heard ? '아직 기록이 없어요. 첫 1등을 노려 봐요!' : this.missed ? '순위를 아직 못 받았어요. 저절로 다시 받아 봐요.' : '순위를 받는 중이에요…' })]))
    const left = DEADLINE - Date.now() - this.skew, d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, rest = left < 36e5 ? `${Math.max(1, Math.ceil(left / 6e4))}분` : `${d ? `${d}일 ` : ''}${h}시간`
    $('due').textContent = this.phase === 'final' ? (this.waiting ? '대회가 끝났어요. 확인 중인 기록이 있어요.' : '대회가 끝났어요.') : this.closed ? '마감됐어요. 늦게 오는 기록을 0시 9분까지 모아요.' : `마감까지 ${rest} 남았어요. 가장 빠른 기록 하나로 겨뤄요.`
  }
}
