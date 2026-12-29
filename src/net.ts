import type { Answer, Ask, Result } from '../shared/rules'

const REMOTE = 'https://ori0a83.taila51692.ts.net/kimm-treasure'
const base = location.hostname.endsWith('github.io') ? REMOTE : `${location.origin}/kimm-treasure`
const KEY = 'kimm-treasure'

const slot = (name: string) => ({
  get: () => localStorage.getItem(`${KEY}-${name}`) ?? '',
  set: (v: string) => localStorage.setItem(`${KEY}-${name}`, v),
})
export const token = slot('token'), nick = slot('nick'), bestTrace = (mode: string) => slot(`trace-${mode}`)

/** A crowded tunnel may leave a new connection hanging instead of refusing it. */
const OPEN_MS = 7000
const ANSWER_MS = 9000
const once = (ask: Ask) => new Promise<Answer>((resolve, reject) => {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`)
  let timer = setTimeout(() => { ws.close(); reject(new Error('busy')) }, OPEN_MS)
  ws.onopen = () => { clearTimeout(timer); timer = setTimeout(() => { ws.close(); reject(new Error('timeout')) }, ANSWER_MS); ws.send(JSON.stringify(ask)) }
  ws.onmessage = e => { clearTimeout(timer); resolve(JSON.parse(e.data)) }
  ws.onclose = () => { clearTimeout(timer); reject(new Error('closed')) }
})

/**
 * Asks over a socket that lives for one answer. The public tunnel admits about twenty connections per address at a time,
 * so an office full of players must never hold one open; a refused try waits a random moment and goes again.
 */
export const ask = async (m: Ask, patience = 45_000): Promise<Answer> => {
  const until = Date.now() + patience
  for (let i = 0; ; i++) {
    try {
      const a = await once(m)
      if (a.t !== 'nope' || !a.retry || Date.now() > until) return a
    } catch (e) {
      if (Date.now() > until) throw e
    }
    await new Promise(r => setTimeout(r, Math.min(4000, 400 * 1.5 ** i) * (0.3 + 1.4 * Math.random())))
  }
}

type Kept = { run: string; trace: string }
const kept = slot('unsent')
const readKept = (): Kept[] => JSON.parse(kept.get() || '[]')

/** Finished runs stay on the phone until the server has answered for them. */
export const keep = (k: Kept) => kept.set(JSON.stringify([...readKept(), k].slice(-12)))
let sending = false
export const sendKept = async (onResult: (r: Result) => void, onRefused: (run: string, why: string) => void) => {
  if (sending || !token.get()) return
  sending = true
  try {
    for (const k of readKept()) {
      const a = await ask({ t: 'finish', token: token.get(), ...k }, 20_000)
      kept.set(JSON.stringify(readKept().filter(o => o.run !== k.run)))
      if (a.t === 'result') onResult(a)
      else if (a.t === 'nope') onRefused(k.run, a.why)
    }
  } catch {
    // no signal: the run is still in storage and the caller tries again on its timer
  } finally {
    sending = false
  }
}
export const unsent = () => readKept().length
