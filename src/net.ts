import { MAX_AGO_MS, MAX_TRACE, type Answer, type Ask, type Result } from '../shared/rules'

const REMOTE = 'https://ori0a83.taila51692.ts.net/kimm-treasure'
/** Two games share this file; each has its own server path and its own drawer in the phone. Only the race is built with a home. */
const KART = typeof __HOME__ === 'string'
/** Which trial this page is, by its path. */
const TRY = location.pathname.split('/')[1] || 'kimm-kart-test'
export const base = KART ? __HOME__ || `${location.origin}/${TRY}` : location.hostname.endsWith('github.io') ? REMOTE : `${location.origin}/kimm-treasure`

/** Trial pages live side by side on one address and so share the phone's storage: each but the first has a drawer of its own, or a run waiting to be sent would go to the wrong server and be lost. */
const KEY = !KART ? 'kimm-treasure' : __HOME__ || TRY === 'kimm-kart-test' ? 'kimm-kart' : TRY
/** Set apart in the same way: what a page keeps for a player of its own server, like their best time. */
export const corner = KEY === 'kimm-kart' ? '' : `-${KEY}`

/** What the phone's storage would not take, because it is full or blocked, lives here until the page closes. */
const memory = new Map<string, string>()
export const slot = (name: string, box: () => Storage = () => localStorage) => ({
  get: () => { try { return memory.get(name) ?? box().getItem(`${KEY}-${name}`) ?? '' } catch { return '' } },
  set: (v: string) => { try { box().setItem(`${KEY}-${name}`, v); memory.delete(name) } catch { memory.set(name, v) } },
})
export const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replaceAll('+', '-').replaceAll('/', '_')
export const token = slot('token'), nick = slot('nick'), bestTrace = (mode: string) => slot(`trace-${mode}`)

/** A crowded tunnel may leave a new connection hanging instead of refusing it. */
const OPEN_MS = 7000
const ANSWER_MS = 9000
type Question = Ask | (() => Ask)
const once = (ask: Question) => new Promise<Answer>((resolve, reject) => {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`)
  let timer = setTimeout(() => { ws.close(); reject(new Error('busy')) }, OPEN_MS)
  ws.onopen = () => { clearTimeout(timer); timer = setTimeout(() => { ws.close(); reject(new Error('timeout')) }, ANSWER_MS); ws.send(JSON.stringify(typeof ask === 'function' ? ask() : ask)) }
  ws.onmessage = e => { clearTimeout(timer); resolve(JSON.parse(e.data)) }
  ws.onclose = () => { clearTimeout(timer); reject(new Error('closed')) }
})

/**
 * Asks over a socket that lives for one answer. The public tunnel admits about twenty connections per address at a time,
 * so an office full of players must never hold one open; a refused try waits a random moment and goes again.
 */
export const ask = async (m: Question, patience = 45_000): Promise<Answer> => {
  const until = Date.now() + patience
  for (let i = 0; ; i++) {
    try {
      return await once(m)
    } catch (e) {
      if (Date.now() >= until) throw e
    }
    await new Promise(r => setTimeout(r, Math.min(4000, 400 * 1.5 ** i) * (0.3 + 1.4 * Math.random())))
  }
}

/** Tells the server when a run began, again and again until it hears, because this is what proves a run that arrives after the deadline. */
export const signalStart = async (run: string, startedAt: number) => {
  const ago = () => performance.now() - startedAt
  while (ago() <= MAX_AGO_MS) {
    try { await ask(() => ({ t: 'go', run, ago: ago() }), 0); return } catch { /* no signal yet: the loop tries again */ }
    await new Promise(r => setTimeout(r, 2000 + Math.random() * 3000))
  }
}

/** worth says which of two runs of one mode is better: only a player's best counts, so a beaten one can be let go. */
type Kept = { run: string; trace: string; mode: string; worth: number
  /** Who drove it: this browser may have gone on as someone else since. */
  token?: string }
const KEEP = 12
const kept = slot('unsent')
/** A list that got damaged must not stop the run that comes after it. */
const readKept = (): Kept[] => { try { const all: unknown = JSON.parse(kept.get() || '[]'); return Array.isArray(all) ? all : [] } catch { return [] } }

/** Finished runs stay on the phone until the server has answered for them; one that gets no answer never holds up the rest. */
export const keep = (k: Kept) => {
  const all = [...readKept(), { token: token.get(), ...k }], beaten = all.length > KEEP ? all.find(a => all.some(b => b !== a && b.mode === a.mode && b.token === a.token && b.worth >= a.worth)) : undefined
  kept.set(JSON.stringify(all.filter(a => a !== beaten)))
}
let sending = false, again = false
/** True when some run got no answer. A call during another one makes that one go round again. */
export const sendKept = async (onResult: (r: Result, mine: boolean) => void, onRefused: (run: string, why: string) => void, patience = 20_000) => {
  again = true
  if (sending || !token.get()) return false
  sending = true
  let failed = false
  try {
    while (again) {
      again = failed = false
      for (const k of readKept()) {
        const a: Answer | null = k.trace.length > MAX_TRACE ? { t: 'nope', why: '기록이 너무 길어서 보낼 수 없어요.' } : await ask({ t: 'finish', token: k.token ?? token.get(), run: k.run, trace: k.trace }, patience).catch(() => null)
        if (!a) { patience = 0; failed = true; continue }
        kept.set(JSON.stringify(readKept().filter(o => o.run !== k.run)))
        if (a.t === 'result') onResult(a, (k.token ?? token.get()) === token.get())
        else if (a.t === 'nope') onRefused(k.run, a.why)
      }
    }
    return failed
  } finally {
    sending = false
  }
}
export const unsent = () => readKept().length
