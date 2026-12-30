import { CODE, SEATS, type Member } from '../../shared/duel'
import { MACHINES } from '../../shared/machines'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
type Acts = { open: () => void; enter: (code: string) => void; ready: (yes: boolean) => void; leave: () => void }
const secs = (ms: number) => { const m = Math.floor(ms / 60_000); return `${m}:${((ms % 60_000) / 1000).toFixed(2).padStart(5, '0')}` }

/** The part of the menu where friends gather: a code to hand on, who is here, and who is ready. */
export class RoomPanel {
  private code = ''; private ready = false
  private seats = new Map<number, number>()
  /** The number of a friend, from coming in until leaving, whoever else comes and goes. */
  seat(id: number) { return this.seats.get(id) ?? 0 }
  constructor(acts: Acts) {
    $('friends').onclick = () => { $('meet').hidden = !$('meet').hidden; $('roomwhy').textContent = ''; if (!$('meet').hidden) $('meet').scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }
    $('open').onclick = () => { this.busy(true); acts.open() }
    const enter = () => { const c = $<HTMLInputElement>('roomcode').value.trim().toUpperCase(); if (!CODE.test(c)) { $('roomwhy').textContent = '코드는 글자와 숫자 네 자리예요.'; return } this.busy(true); acts.enter(c) }
    $('enter').onclick = enter; $('roomcode').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) enter() })
    $('ready').onclick = () => { this.ready = !this.ready; acts.ready(this.ready) }
    $('leave').onclick = acts.leave
    $('share').onclick = () => void this.share()
  }
  private busy(on: boolean) { $<HTMLButtonElement>('open').disabled = $<HTMLButtonElement>('enter').disabled = on; $('roomwhy').textContent = on ? '연결하는 중이에요…' : '' }
  private get link() { return `${location.origin}${location.pathname}?room=${this.code}` }
  private async share() {
    const said = $('share'), was = said.textContent
    try {
      if (navigator.share) { await navigator.share({ title: '기계연 레이스 대전', text: `기계연 레이스에서 한 판 붙어요! 방 코드 ${this.code}`, url: this.link }); return }
      await navigator.clipboard.writeText(this.link); said.textContent = '링크를 복사했어요'
    } catch (e) {
      // closing the share sheet is no failure; a browser that may not copy still shows the link
      if ((e as Error).name === 'AbortError') return
      said.textContent = this.link
    }
    setTimeout(() => { said.textContent = was }, 4000)
  }
  /** Shows a room as the server tells it. fresh: back from a race, with its result. */
  show(code: string, you: number, list: Member[], racing: boolean) {
    this.busy(false)
    if (code !== this.code) this.seats.clear()
    for (const id of this.seats.keys()) if (!list.some(p => p.id === id)) this.seats.delete(id)
    for (const p of list) if (!this.seats.has(p.id)) this.seats.set(p.id, [1, 2, 3, 4].find(n => ![...this.seats.values()].includes(n)) ?? 0)
    this.code = code; this.ready = list.find(p => p.id === you)?.ready ?? false
    document.body.classList.add('inroom'); $('room').hidden = false; $('meet').hidden = true
    $('code4').textContent = code
    const ran = list.some(p => p.raced && !racing), order = ran ? [...list].sort((a, b) => (a.raced ? a.place || 90 : 99) - (b.raced ? b.place || 90 : 99)) : list
    // four rows always, so that nothing moves under a thumb when somebody comes or goes
    const empty = Array.from({ length: Math.max(0, SEATS - list.length) }, () => Object.assign(document.createElement('li'), { className: 'empty', textContent: ran ? '빈자리' : '기다리는 중…' }))
    $('members').replaceChildren(...order.map(p => {
      const li = document.createElement('li'), piece = (tag: string, textContent: string, className = '') => Object.assign(document.createElement(tag), { textContent, className }), who = piece('div', '', 'who'), under = piece('div', ''), n = this.seat(p.id)
      if (p.id === you) li.className = 'me'
      // the name has a line to itself: ten letters fit the smallest phone
      under.append(...(p.id === you ? [piece('em', '나')] : []), piece('small', MACHINES[p.kind].name), piece('span', !p.here ? '연결 끊김' : p.ready ? '준비됨' : ran && p.raced && p.place ? secs(p.ms) : '고르는 중', p.ready ? 'on' : ''))
      who.append(piece('b', p.nick), under); li.append(piece('u', String(n), `seat s${n}`), who)
      if (ran && p.raced) li.append(piece('i', p.place ? `${p.place}등` : '못 들어옴', p.place === 1 ? 'first' : ''))
      return li
    }), ...empty)
    const here = list.filter(p => p.here), late = racing && !list.find(p => p.id === you)?.raced
    $('roomsay').textContent = late ? '지금 판이 끝나면 같이 달려요.' : here.length < 2 ? `링크나 코드를 보내 친구를 불러요. ${SEATS}명까지 들어와요.` : this.ready ? '모두 준비하면 바로 출발해요.' : ran ? '한 판 더? 코스는 새로 나와요.' : '다 같이 준비를 누르면 출발해요.'
    $('ready').textContent = this.ready ? '준비 취소' : ran ? '한 판 더 준비' : '준비'
    $<HTMLButtonElement>('ready').disabled = late
  }
  hide(why = '') { this.busy(false); document.body.classList.remove('inroom'); $('room').hidden = true; if (why) { $('meet').hidden = false; $('roomwhy').textContent = why } }
}
