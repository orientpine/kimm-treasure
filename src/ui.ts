import { campus, stopName } from '../shared/campus'
import { DEADLINE, DEADLINE_RULE, type Phase, type Result, type Standing } from '../shared/rules'
import { quality } from './quality'

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const secs = (ms: number) => { const s = ms / 1000, m = Math.floor(s / 60); return m ? `${m}분 ${(s - m * 60).toFixed(2)}초` : `${s.toFixed(2)}초` }
/** Time left, rounded up once so minutes and seconds turn over together. */
export const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e }

export const modeName = (m: string) => (m === 'hunt' ? '보물찾기' : m === 'total' ? '종합' : campus.courses.find(c => c.id === m)?.name ?? m)
export const courseLine = (stops: string[]) => stops.map(stopName).join(' → ')

const TABS = ['total', 'hunt', ...campus.courses.map(c => c.id)]
const TAB_NAMES: Record<string, string> = { hunt: '보물', c1: 'S동', c2: '정문', c3: '대종주' }
let tab = 'total', boards: Standing['boards'] = {}, me = '', phase: Phase = 'open', skew = 0, waiting = 0

export const setMe = (nick: string) => { me = nick }
export const showBoards = (s?: Standing) => {
  if (s) { boards = s.boards; phase = s.phase; waiting = s.waiting; skew = s.now - Date.now() }
  $('tabs').replaceChildren(...TABS.map(t => {
    const e = el('button', TAB_NAMES[t] ?? modeName(t)); e.type = 'button'; e.role = 'tab'; e.ariaSelected = String(t === tab)
    e.onclick = () => { tab = t; showBoards() }
    return e
  }))
  const rows = boards[tab] ?? []
  $('board').replaceChildren(...(rows.length ? rows.map((r, i) => {
    const li = el('li', '', r.nick === me ? 'me' : '')
    li.append(el('b', `${i + 1}`), el('span', r.nick), el('span', tab === 'hunt' || tab === 'total' ? `${r.score}점` : `${secs(r.ms!)}`))
    return li
  }) : [el('li', '아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요.', 'none')]))
  due()
}

const timeLeft = () => DEADLINE - (Date.now() + skew)
export const closed = () => phase !== 'open' || timeLeft() <= 0
export const due = () => {
  const left = timeLeft(), p = $('due')
  if (phase === 'settling' || (phase === 'open' && left <= 0)) { p.textContent = '마감됐어요. 늦게 도착하는 기록을 모아 0시 9분에 순위를 확정해요.'; return }
  if (phase === 'final' && waiting) { p.replaceChildren(el('b', '대회가 끝났어요. '), document.createTextNode('확인 중인 기록이 있어요. 확인이 끝나면 1등을 알려 드려요.')); return }
  if (phase === 'final') {
    const w = boards.total?.[0]
    p.replaceChildren(el('b', '대회가 끝났어요. '), document.createTextNode(w ? `종합 1등은 ${w.nick} (${w.score}점)입니다.` : '순위가 확정됐습니다.'))
    return
  }
  const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60
  p.replaceChildren(document.createTextNode('1월 3일 23:59 마감. 종합 1등에게 스타벅스 상품권. '), el('b', `${d ? `${d}일 ` : ''}${h}시간 ${m}분 남음`))
}

export const showModes = (best: Record<string, number>, pick: (mode: string) => void) => {
  const card = (mode: string, title: string, line: string, right: string, cls = '', off = false) => {
    const b = el('button', '', `mode ${cls}`); b.type = 'button'; b.disabled = off
    b.append(el('strong', title), el('span', line), el('em', right)); b.onclick = () => pick(mode)
    return b
  }
  $('modes').replaceChildren(
    card('hunt', '보물찾기', '3분 동안 숨은 톱니를 찾아요. 황금 로봇은 200점.', best.hunt ? `최고 ${best.hunt}점` : '', 'hunt', phase !== 'open'),
    ...campus.courses.map(c => card(c.id, c.name, courseLine(c.stops), best[c.id] ? `${secs(best[c.id])}` : '', '', phase !== 'open')),
    card('free', '그냥 걸어 보기', '기록 없이 길을 익혀요.', '', 'free'))
}

let toastTimer = 0
export const toast = (text: string, kind: '' | 'gold' | 'bad' = '', ms = 1800) => {
  const t = $('toast'); t.textContent = text; t.className = `on ${kind}`
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { t.className = '' }, ms)
}
export const hush = () => { $('toast').className = '' }
export const big = (text: string) => { $('big').textContent = text }
export const sense = (v: number) => $('sense').querySelectorAll('i').forEach((e, i) => e.classList.toggle('on', i < v))

/** Shows the run at once from the phone's own count; the rank fills in when the server has replayed it. */
export const showResult = (m: { mode: string; ms: number; score: number; found: number }, code: string, again: () => void, menu: () => void) => {
  const hunt = m.mode === 'hunt', box = el('div'), acts = el('div', '', 'acts'), a = el('button', '다시 하기', 'first'), b = el('button', '처음으로'), line = el('p', '기록을 보내는 중이에요.')
  a.onclick = again; b.onclick = menu; acts.append(a, b)
  box.append(el('h2', hunt ? `보물찾기 · 보물 ${m.found}개` : `${modeName(m.mode)} 완주`), el('div', hunt ? `${m.score}점` : `${secs(m.ms)}`, 'score'), line)
  const c = el('p', '상품 확인 코드 ', 'code'); c.append(el('b', code), document.createTextNode(' 1등이면 이 코드로 본인을 확인해요. 남에게 보여 주지 마세요.'))
  box.append(c, acts)
  $('result').replaceChildren(box); $('result').hidden = false
  a.focus()
  return {
    done: (r: Result) => {
      const best = hunt ? r.score >= r.best : r.ms <= r.best
      line.textContent = r.held ? '마감 뒤에 도착했고 출발이 확인되지 않아, 운영자가 확인한 뒤 순위에 넣어요.' : !r.saved ? '마감 뒤라 기록에는 들어가지 않아요.' : `${best ? '내 최고 기록!' : `내 최고는 ${hunt ? `${r.best}점` : `${secs(r.best)}`}`} 지금 ${r.rank}등${hunt ? '' : `, 종합 점수 ${r.score}점`}`
    },
    say: (text: string) => { line.textContent = text },
  }
}

$('rule').textContent = DEADLINE_RULE
$('keys').textContent = quality.phone ? '화면 왼쪽을 밀면 달리고, 오른쪽을 밀면 둘러봐요.' : 'WASD로 달리고, 화면을 누르거나 끌어서 둘러봐요. V는 1인칭, Esc는 마우스 풀기.'
