import { DEADLINE, MAX_AGO_MS, type Row, type Standing, type Ticket, type Welcome } from '../../shared/rules'
import { MACHINES } from '../../shared/machines'
import { RULES } from '../../shared/tape'
import { device, flat } from './person'
import { ask, keep, newToken, nick, sendKept, signalStart, slot, token, unsent } from '../net'

/** The prize code is kept here too, because a browser linked by code cannot work it out from its own token. */
const code = slot('code')
/** Everyone this browser raced as before a code was typed, so nobody loses the code that proves a win. */
type Before = { nick: string; code: string }
const earlier = slot('codes-before'), before = (): Before[] => { try { return JSON.parse(earlier.get() || '[]') } catch { return [] } }
const spaced = (c: string) => c.replace(/^(.{4})/, '$1 '), plain = (typed: string) => typed.replace(/\s/g, '').toUpperCase()

const $ = (id: string) => document.getElementById(id)!
type Mine = { map: string; rank: number; ms: number }
/** The board as last seen and my last known place, for whoever opens the page without a signal. */
const lastBoard = slot('board'), lastPlaces = slot('places'), read = <T>(s: { get: () => string }): T | null => { try { return JSON.parse(s.get() || 'null') as T | null } catch { return null } }
export const secs = (ms: number) => { const m = Math.floor(ms / 60_000); return `${m}:${((ms % 60_000) / 1000).toFixed(2).padStart(5, '0')}` }
export type Outcome = { ms: number; rank: number; best: boolean; held: boolean; saved: boolean; alike?: boolean }

export const OFFLINE = '연결이 안 돼요. 신호를 확인하고 조금 뒤 다시 눌러 주세요.'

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
  /** Called whenever the board or my place has been drawn anew. */
  drawn = () => {}
  private whole = false
  /** Whether a board has ever arrived, and whether the last try for one failed: an unknown board is not an empty one. */
  private heard = false; private missed = false

  constructor(private mode: string, private outdated: () => void) {
    const old = read<{ map: string; rows: Row[] }>(lastBoard)
    if (old?.map === RULES) this.boards = { [mode]: old.rows }
    this.was = this.standing()?.rank ?? 0; this.card(); this.show()
  }
  /** My place when this page was opened, to say so when others have gone past since. */
  private was = 0
  private standing() { const s = read<Record<string, Mine>>(lastPlaces)?.[code.get()]; return s?.map === RULES && s.ms > 0 ? s : null }
  /** Who this browser races as, as far as the server has said so. */
  get owner() { return code.get() ? this.joined || nick.get() : '' }
  get code() { return code.get() }
  /** Whether the board has come from the server on this visit. */
  get known() { return this.heard }
  /** How many are on the board, and where I am, 0 for not at all. */
  get size() { return (this.boards[this.mode] ?? []).length }
  private served = 0
  /** Whether best can be trusted to be all there is: a browser with a code that has not reached the server yet may have a faster run elsewhere. */
  get sure() { return !this.owner || !!this.joined }
  /** My best as the server knows it, in milliseconds, also what was driven in another browser; 0 for none. The board alone would not do: it ends at the twentieth. */
  get best() { const all = [this.served, (this.owner && (this.boards[this.mode] ?? []).find(r => r.nick === this.owner)?.ms) || 0, this.standing()?.ms ?? 0].filter(ms => ms > 0); return all.length ? Math.min(...all) : 0 }
  get place() { return (this.boards[this.mode] ?? []).findIndex(r => r.nick === this.owner) + 1 || (this.standing()?.rank ?? 0) }
  toggle() { this.whole = !this.whole; this.show() }
  private card() { const c = code.get(), b = $('mycode').querySelector('b')!; $('mycode').hidden = !c; b.textContent = spaced(c); b.ariaLabel = [...c].join(' ')
    const was = before().filter(b => b.code !== c)
    $('before').hidden = !was.length; $('before').textContent = `전에 쓰던 코드: ${was.map(b => `${b.nick} ${spaced(b.code)}`).join(', ')}` }
  /** The code this phone still has for someone who raced here before. */
  codeOf(name: string) { return before().find(b => flat(b.nick) === flat(name) && b.code !== code.get())?.code ?? '' }
  private putAside() { const c = code.get(); if (c) earlier.set(JSON.stringify([{ nick: this.joined || nick.get(), code: c }, ...before().filter(b => b.code !== c)])) }
  /** The next name typed here is someone else's: whoever raced before keeps name, records and code. */
  fresh() { this.putAside(); token.set(newToken()); code.set(''); nick.set(''); this.tickets.clear(); this.joined = this.asked = this.me = ''; this.was = this.served = 0; this.card(); this.show() }

  private take(s: Standing) {
    if (s.map !== RULES) { this.stale = true; this.outdated(); return false }
    this.heard = true; this.missed = false; this.boards = s.boards; lastBoard.set(JSON.stringify({ map: RULES, rows: s.boards[this.mode] ?? [] })); this.skew = s.now - Date.now(); this.phase = s.phase; this.waiting = s.waiting; this.show()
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
    if (!a) return '연결이 안 돼요. 잠시 뒤 다시 해 주세요.'
    if (a.t === 'nope') return a.why
    if (a.t !== 'welcome' || !this.take(a)) return '새 판이 나왔어요. 새로 고친 뒤 다시 해 주세요.'
    const old = code.get(), now = plain(typed)
    if (old && old !== now) this.putAside()
    token.set(fresh); code.set(now); this.tickets.clear(); this.was = this.standing()?.rank ?? 0
    this.enter(a, a.nick)
    return ''
  }
  private enter(a: Welcome, name: string) {
    this.joined = a.nick; this.asked = name; this.me = token.get(); nick.set(a.nick); this.served = a.best?.[this.mode] ?? 0
    if (a.code) code.set(a.code)
    this.card()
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
    const failed = await sendKept((r, mine) => { if (mine && r.best > 0) { if (this.me === token.get()) this.served = r.best; lastPlaces.set(JSON.stringify({ ...read<Record<string, Mine>>(lastPlaces), [code.get()]: { map: RULES, rank: r.rank, ms: r.best } })); this.was = 0 } this.take(r); this.tell(r.run, { ms: r.ms, rank: r.rank, best: r.saved && r.best === r.ms, held: r.held, alike: r.alike, saved: r.saved }); if (!this.stale && mine && this.me === token.get()) for (const t of r.next) if (!this.tickets.has(t.mode)) this.tickets.set(t.mode, { ...t, who: this.me }) }, (run, why) => this.tell(run, why), 9000)
    // whatever is still here has not been answered yet
    if (failed) for (const run of [...this.hear.keys()]) this.tell(run, '')
  }
  private tell(run: string, o: Outcome | string) { const f = this.hear.get(run); if (o) this.hear.delete(run); f?.(o) }
  async ghost(mode: string, who: 'top' | 'above') { const a = await ask({ t: 'ghost', mode, who, token: token.get() }, 6000).catch(() => null); return a?.t === 'ghost' ? a : null }

  /** One of the first three once all is settled: the code they have to send then stands right under the words that ask for it. */
  won = false; settled = false
  placeCard() { const by = $(this.won ? 'how' : 'prize'), card = $('mycode'); if (!$('menu').classList.contains('done') && by.nextElementSibling !== card) by.after(card) }
  /** After the deadline the page says first that it is over, and to whom it matters what is left to do. */
  private over(place: number, rows: Row[]) {
    const done = this.phase === 'final' && !this.waiting
    // whoever still looks at their result has to read it as well
    this.settled = done; if (done) { $('how').hidden = false; if (/위예요/.test($('news').textContent ?? '')) $('news').textContent = '' }
    this.won = done && place > 0 && place <= 3 && !!code.get()
    $('menu').classList.add('over'); $('menu').classList.toggle('won', this.won); this.placeCard()
    $('standings').textContent = done ? '최종 순위' : '순위'; $('seen').textContent = '이제 달리는 것은 연습이에요'
    $('prize').querySelector('b')!.textContent = '1월 3일 23:59에 마감했어요. 1등부터 3등에게 특별히 작성한 프롬프트 두 개씩'
    $('aim').textContent = !done ? '마감됐어요. 이제 달려도 순위에는 안 올라가요.'
      : place > 0 && place <= 3 ? `대회가 끝났어요. 최종 ${place}위! 1월 7일까지 확인 코드를 짱돌에게 보내 주세요. 사람이 확인한 뒤 확정해요.`
      : `대회가 끝났어요.${place ? ` 최종 ${place}위예요.` : ''} 이제 달려도 순위에는 안 올라가요.`
    // someone may have placed under a name used here before
    if (done) for (const b of before()) { const n = rows.findIndex(r => r.nick === b.nick) + 1; if (n > 0 && n <= 3 && b.code !== code.get()) $('aim').textContent += ` ${device()}에서 달린 ${b.nick}도 최종 ${n}위예요. 1월 7일까지 코드 ${spaced(b.code)}를 짱돌에게 보내 주세요.` }
  }

  private show() {
    const rows: Row[] = this.boards[this.mode] ?? [], me = this.owner, at = me ? rows.findIndex(r => r.nick === me) : -1, last = at < 0 && this.phase === 'open' ? this.standing() : null,
      // twenty places come from the server: with a full board, whoever is missing has either fallen off it or was never on it
      full = this.heard && rows.length >= 20, fell = full && last && last.rank <= rows.length ? last : null, far = last && !fell && (full || !this.heard) ? last : null
    const line = (rank: number, name: string, ms: number, kind = -1) => {
      const li = document.createElement('li'), who = document.createElement('div'), put = (tag: string, textContent: string, className = '') => Object.assign(document.createElement(tag), { textContent, className })
      if (name === me) li.className = 'me'
      who.className = 'who'; who.append(put('b', name), ...(name === me ? [put('em', '나')] : []), put('small', MACHINES[kind]?.name ?? '')); li.append(put('span', `${rank}위`), who, put('span', secs(ms), 'time')); return li
    }
    const gap = () => Object.assign(document.createElement('li'), { className: 'gap', textContent: '⋯' })
    // the first three and those around me; the rest on request
    const seen = this.whole || rows.length <= 7 ? rows.map((_, i) => i) : [...new Set([0, 1, 2, ...(at < 0 ? [3, 4] : [at - 1, at, at + 1])])].filter(i => i >= 0 && i < rows.length).sort((a, b) => a - b).flatMap((i, n, all) => (n && i === all[n - 1] + 2 ? [i - 1, i] : [i]))
    $('board').replaceChildren(...(rows.length ? seen.flatMap((i, n) => [...(n && i > seen[n - 1] + 1 ? [gap()] : []), line(i + 1, rows[i].nick, rows[i].ms ?? 0, rows[i].kind)]) : [Object.assign(document.createElement('li'), { className: 'gap', textContent: this.heard ? '아직 기록이 없어요. 첫 1등을 노려 봐요!' : this.missed ? '순위를 아직 못 받았어요. 저절로 다시 받아 봐요.' : '순위를 받는 중이에요…' })]), ...(far ? [gap(), line(far.rank, me, far.ms)] : []))
    $('whole').hidden = rows.length <= 7; $('whole').textContent = this.whole ? '줄여서 보기' : `${rows.length}위까지 모두 보기`
    const place = at < 0 ? far?.rank ?? 0 : at + 1, best = at < 0 ? far?.ms ?? 0 : rows[at].ms ?? 0
    // the server ends the contest, not the clock of the phone
    if (this.phase !== 'open') this.over(at + 1, rows)
    else $('aim').textContent = fell ? `내 최고 ${secs(fell.ms)}, 지금 ${rows.length}위 밖 (전에는 ${fell.rank}위)` : place ? `내 최고 ${secs(best)}, ${at >= 0 && this.heard ? '지금' : '지난번'} ${place}위${at >= 0 && this.heard && this.was && place > this.was ? ` (전에는 ${this.was}위)` : ''}` : '목적점 여섯 곳을 지나 정문에 골인! 2분쯤 걸리고, 화면을 떠나도 시계는 가요.'
    $('net').textContent = this.missed && !this.closed ? '지금 연결이 안 돼요. 이대로 달리면 순위에 안 올라갈 수 있어요.' : ''
    this.drawn(); const waiting = unsent(); $('unsent').textContent = waiting ? `보내지 못한 기록 ${waiting}개가 ${device()}에 있어요. 연결되면 저절로 보내요.` : ''
    const left = DEADLINE - Date.now() - this.skew, d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, rest = left < 36e5 ? `${Math.max(1, Math.ceil(left / 6e4))}분` : `${d ? `${d}일 ` : ''}${h}시간`
    $('due').textContent = (!this.heard && rows.length ? '지난번에 본 순위예요. ' : '') + (this.phase === 'final' ? (this.waiting ? '아직 확인 중인 기록이 있어서 순위가 바뀔 수 있어요.' : '가장 빠른 기록 하나로 겨뤘어요.') : this.phase !== 'open' ? '늦게 오는 기록을 0시 9분까지 모아요.' : this.closed ? '1월 3일 23:59에 마감해요.' : `마감까지 ${rest} 남았어요. 가장 빠른 기록 하나로 겨뤄요.`)
  }
}
