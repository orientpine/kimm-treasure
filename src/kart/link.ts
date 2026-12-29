import type { Input, Kart } from '../../shared/kart'
import type { Happening } from '../../shared/race'
import { pack, unpack, type Hear, type Placed, type Say } from '../../shared/wire'

/** Without a room by then, computers are better company than a spinning wheel. */
const OPEN_MS = 4000, LOBBY_MS = 11_000, PINGS = 6
/** A line that breaks in the middle of a race is tried again for this long; the server keeps the place a little longer. */
const RETRY_MS = 3000, RETRY_GAP = 350
type Start = Extract<Hear, { t: 'start' }>
export type Ears = { lobby: (people: number, left: number) => void; start: (s: Start) => void; put: (list: Placed[]) => void; did: (list: Happening[]) => void; left: (id: number) => void; over: () => void; shaky: () => void; back: () => void; lost: () => void }

/** One race's line to the server. After over() or lost() it is dead; a new race opens a new one. */
export class Link {
  private ws!: WebSocket
  private key = ''; private brokeAt = 0; private why = ''; private unsaid: Say[] = []
  private timer: number; private lag = Infinity; private skew = 0; private done = false; private pinger = 0
  private begun = false
  /** Round trip of the best ping, in ms. */
  get delay() { return this.lag }

  /** For tests: pulls the plug. */
  cut() { this.ws.close() }

  constructor(private url: string, private hello: Extract<Say, { t: 'join' }>, private ears: Ears) {
    this.timer = window.setTimeout(() => this.lose(), OPEN_MS)
    this.open()
  }
  private open() {
    const ws = this.ws = new WebSocket(this.url), mine = () => ws === this.ws && !this.done
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => {
      if (!mine()) return
      if (this.begun) return void this.say({ t: 'back', key: this.key, why: this.why })
      clearTimeout(this.timer); this.timer = window.setTimeout(() => this.lose(), LOBBY_MS)
      this.say(this.hello)
      let n = 0
      const ping = () => { this.say({ t: 'ping', at: performance.now() }); if (++n === PINGS) { clearInterval(this.pinger); this.pinger = window.setInterval(ping, 3000) } }
      this.pinger = window.setInterval(ping, 180); ping()
    }
    ws.onmessage = e => {
      if (!mine()) return
      if (typeof e.data !== 'string') return this.ears.put(unpack(new Uint8Array(e.data)))
      const m: Hear = JSON.parse(e.data)
      if (m.t === 'pong') { const rtt = performance.now() - m.at; if (rtt < this.lag) { this.lag = rtt; this.skew = m.now + rtt / 2 - performance.now() } }
      else if (m.t === 'lobby') this.ears.lobby(m.people, m.left)
      else if (m.t === 'start') { clearTimeout(this.timer); this.begun = true; this.key = m.key; if (this.lag === Infinity) this.skew = m.now - performance.now(); this.ears.start(m) }
      else if (m.t === 'back') { clearTimeout(this.timer); this.brokeAt = 0; for (const s of this.unsaid.splice(0)) this.say(s); this.ears.back() }
      else if (m.t === 'did') this.ears.did(m.list)
      else if (m.t === 'left') this.ears.left(m.id)
      else { this.close(); this.ears.over() }
    }
    ws.onclose = e => { if (mine()) this.broke(`${e.code} ${e.reason}`) }
  }
  private broke(code: string) {
    if (!this.begun) return this.lose()
    const now = performance.now()
    if (!this.brokeAt) { this.brokeAt = now; this.why = `${code}, 화면 ${document.visibilityState}, 망 ${navigator.onLine ? '있음' : '없음'}`; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.lose(), RETRY_MS); this.ears.shaky() }
    setTimeout(() => { if (!this.done && this.brokeAt) this.open() }, RETRY_GAP)
  }
  /** The server's clock. */
  now(at = performance.now()) { return at + this.skew }
  get racing() { return this.begun && !this.done }
  private say(m: Say) { if (this.ws.readyState === 1 && !(this.brokeAt && m.t !== 'back')) this.ws.send(JSON.stringify(m)); else if (m.t === 'did') this.unsaid.push(m) }
  did(list: Happening[]) { this.say({ t: 'did', list }) }
  place(id: number, tick: number, k: Kart, i: Input) { if (!this.brokeAt && this.ws.readyState === 1 && this.ws.bufferedAmount < 4000) this.ws.send(pack(id, tick, k, i)) }
  close() { if (this.done) return; this.done = true; clearTimeout(this.timer); clearInterval(this.pinger); this.ws.close() }
  private lose() { if (this.done) return; this.close(); this.ears.lost() }
}
