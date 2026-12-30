import { campus, edgeDist, inPoly } from './campus'

export const SPEED = 8.5
export const BODY = 0.45
export const DOOR_R = 5
export const PICK_R = 2.4
export const REVEAL_R = 32
export const SENSE_R = 90
export const HUNT_MS = 180_000
/** Runs that ended in time may still arrive this long after the deadline from a phone that had no signal. */
export const GRACE_MS = 10 * 60_000
export const COUNTDOWN_MS = 3_000
/** A course run ends here, so its trace always fits in one upload. */
export const MAX_RUN_MS = 10 * 60_000
export const MAX_TRACE = 185_000
/** A start signal may be this late and still count as proof; it must also arrive before the deadline. */
export const MAX_AGO_MS = 60_000
export const DEADLINE_RULE = '1월 3일 23:59까지 골인한 기록만 순위에 들어가요. 신호가 약해 늦게 온 기록은 0시 9분까지 받고, 출발이 확인되지 않으면 운영자가 확인한 뒤 넣어요.'
export const DEADLINE = Date.parse('2027-01-03T23:59:00+09:00')

export const KINDS = [
  { name: '청동 톱니', points: 10, count: 20 },
  { name: '은 톱니', points: 30, count: 10 },
  { name: '금 톱니', points: 60, count: 5 },
  { name: '황금 로봇', points: 200, count: 1 },
] as const

export const digest = (s: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}
/** Names this exact campus. A page and a server that disagree on it would judge the same run differently. */
export const MAP = digest(JSON.stringify(campus))

export type Mode = 'hunt' | string
export const course = (id: string) => campus.courses.find(c => c.id === id)

/** Fastest possible run is worth 1000; the grid path overestimates diagonals by up to 8 %. */
export const coursePoints = (id: string, ms: number) => {
  const c = course(id)
  if (!c || ms <= 0) return 0
  return Math.min(1000, Math.round((1000 * ((c.length * 0.92) / SPEED)) / (ms / 1000)))
}

export const blocked = (x: number, z: number, margin: number) => {
  if (!inPoly(x, z, campus.bound)) return true
  for (const b of campus.buildings) {
    const inside = inPoly(x, z, b.poly)
    if (margin >= 0 ? inside || edgeDist(x, z, b.poly) < margin : inside && edgeDist(x, z, b.poly) > -margin) return true
  }
  return false
}

const BAD = ['시발', '씨발', '씨팔', '시팔', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '개새', '새끼', '지랄', 'ㅈㄹ', '좆', '존나', '졸라', '보지', '자지', '섹스', '창녀', '걸레', '느금', '니애미', '엠창', '씹', '꺼져', '한남', '한녀', '김치녀', '일베', '운지', '노무', '홍어', '짱깨', '쪽바리', 'fuck', 'shit', 'bitch', 'sex', 'nigg', 'cunt', 'dick', 'porn', 'asshole', '관리자', '운영자', 'admin']

export const cleanNick = (raw: unknown): { ok: true; nick: string } | { ok: false; why: string } => {
  if (typeof raw !== 'string') return { ok: false, why: '닉네임을 적어 주세요.' }
  const nick = raw.normalize('NFC').trim().replace(/\s+/g, ' ')
  if (nick.length < 2 || nick.length > 10) return { ok: false, why: '닉네임은 2~10글자로 적어 주세요.' }
  if (!/^[가-힣ㄱ-ㅎa-zA-Z0-9_ ]+$/.test(nick)) return { ok: false, why: '한글, 영어, 숫자만 쓸 수 있어요.' }
  const flat = nick.toLowerCase().replace(/[^가-힣ㄱ-ㅎa-z]/g, '')
  if (BAD.some(w => flat.includes(w))) return { ok: false, why: '다른 닉네임으로 부탁해요.' }
  return { ok: true, nick }
}

/** kind: the machine it was driven with, where there is a choice. */
export type Row = { nick: string; score: number; ms?: number; at: number; kind?: number }
export type Boards = Record<string, Row[]>
export type Phase = 'open' | 'settling' | 'final'
/** waiting: runs a person still has to decide on, which may change the order. */
export type Standing = { map: string; waiting: number; boards: Boards; phase: Phase; now: number }

/**
 * Every exchange is one question and one answer on a connection that closes right away.
 * Tickets are handed out ahead of time, so starting a run needs no connection and finishing it needs one.
 */
/** A frame that came late: how late, how much of it was the page's own work, where it was, and which costly things had just happened. */
export type Hitch = { ms: number; work: number; x: number; z: number; tick: number; what: string }
/** How evenly pictures came on one device. The trial keeps these to find out where phones struggle; there is nothing in them about who it was. */
export type Load = Record<'wide' | 'tall' | 'dpr' | 'ratio' | 'level' | 'hz' | 'idle' | 'half' | 'frames' | 'ms' | 'work' | 'calls' | 'triangles' | 'textures' | 'shapes', number> & { bins: number[]; late: Hitch[] }
export type Ask =
  | { t: 'join'; nick: string; token?: string; again?: boolean }
  | { t: 'link'; code: string; token: string }
  | { t: 'boards' }
  | { t: 'start'; token: string; mode: Mode }
  | { t: 'go'; run: string; ago: number }
  | { t: 'finish'; token: string; run: string; trace: string }
  | { t: 'perf'; load: Load }
  | { t: 'ghost'; token?: string; mode: Mode; who: 'top' | 'above' }
/** code is empty on a device that was linked by code: it has just typed it. */
export type Welcome = Standing & { t: 'welcome'; nick: string; token: string; code: string; best: Record<string, number>; next: Ticket[] }
export type Ticket = { t: 'ticket'; run: string; mode: Mode; hidden: Sealed }
export type Result = Standing & { t: 'result'; run: string; mode: Mode; ms: number; score: number; found: number; best: number; rank: number; saved: boolean; held: boolean
  /** Held because it is so much like someone else's run. */
  alike?: boolean; next: Ticket[] }
export type Answer = Welcome | Ticket | Result | (Standing & { t: 'boards' }) | { t: 'ghost'; nick: string; ms: number; path: string } | { t: 'ok' } | { t: 'nope'; why: string }
/** Treasure positions keyed by map cell. This only keeps them out of plain sight: anyone willing to read the code can try every cell. */
export type Sealed = Record<string, number>
