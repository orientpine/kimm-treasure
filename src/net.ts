import type { FromClient, FromServer } from '../shared/rules'

const REMOTE = 'https://ori0a83.taila51692.ts.net/kimm-treasure'
const base = location.hostname.endsWith('github.io') ? REMOTE : `${location.origin}/kimm-treasure`
const TOKEN = 'kimm-treasure-token'

export const saved = {
  get token() { return localStorage.getItem(TOKEN) ?? undefined },
  set token(v) { if (v) localStorage.setItem(TOKEN, v) },
  get nick() { return localStorage.getItem('kimm-treasure-nick') ?? '' },
  set nick(v) { localStorage.setItem('kimm-treasure-nick', v) },
}

export const fetchBoards = async () => {
  const r = await fetch(`${base}/boards`, { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error(`boards ${r.status}`)
  return r.json()
}

export class Net {
  private ws: WebSocket | null = null
  private nick = ''
  private tries = 0
  onMessage: (m: FromServer) => void = () => {}
  onLink: (up: boolean) => void = () => {}

  get up() { return this.ws?.readyState === WebSocket.OPEN }

  join(nick: string) {
    this.nick = nick
    if (this.up) return this.send({ t: 'hello', nick, token: saved.token })
    this.open()
  }

  /** Stops retrying, e.g. when the server refused the nickname. */
  drop() { this.nick = ''; this.ws?.close() }

  private open() {
    const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`)
    this.ws = ws
    ws.onopen = () => { this.tries = 0; this.onLink(true); this.send({ t: 'hello', nick: this.nick, token: saved.token }) }
    ws.onmessage = e => this.onMessage(JSON.parse(e.data))
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.onLink(false)
      if (this.nick) setTimeout(() => { if (this.nick && !this.up) this.open() }, Math.min(8000, 700 * 2 ** this.tries++))
    }
  }

  send(m: FromClient) { if (this.up) this.ws!.send(JSON.stringify(m)) }
}
