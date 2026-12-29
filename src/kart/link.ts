import type { Input, Kart } from '../../shared/kart'
import type { Happening } from '../../shared/race'
import { pack, unpack, type Hear, type Placed, type Say } from '../../shared/wire'

/** Without a room by then, computers are better company than a spinning wheel. */
const OPEN_MS = 4000, LOBBY_MS = 11_000, PINGS = 6
type Start = Extract<Hear, { t: 'start' }>
export type Ears = { lobby: (people: number, left: number) => void; start: (s: Start) => void; put: (list: Placed[]) => void; did: (list: Happening[]) => void; left: (id: number) => void; over: () => void; lost: () => void }

/** One race's line to the server. After over() or lost() it is dead; a new race opens a new one. */
export class Link {
  private ws: WebSocket
  private timer: number; private lag = Infinity; private skew = 0; private done = false; private pinger = 0
  private begun = false
  /** Round trip of the best ping, in ms. */
  get delay() { return this.lag }

  constructor(url: string, hello: Extract<Say, { t: 'join' }>, private ears: Ears) {
    this.ws = new WebSocket(url)
    this.ws.binaryType = 'arraybuffer'
    this.timer = window.setTimeout(() => this.lose(), OPEN_MS)
    this.ws.onopen = () => {
      clearTimeout(this.timer); this.timer = window.setTimeout(() => this.lose(), LOBBY_MS)
      this.say(hello)
      let n = 0
      const ping = () => { this.say({ t: 'ping', at: performance.now() }); if (++n === PINGS) { clearInterval(this.pinger); this.pinger = window.setInterval(ping, 3000) } }
      this.pinger = window.setInterval(ping, 180); ping()
    }
    this.ws.onmessage = e => {
      if (this.done) return
      if (typeof e.data !== 'string') return this.ears.put(unpack(new Uint8Array(e.data)))
      const m: Hear = JSON.parse(e.data)
      if (m.t === 'pong') { const rtt = performance.now() - m.at; if (rtt < this.lag) { this.lag = rtt; this.skew = m.now + rtt / 2 - performance.now() } }
      else if (m.t === 'lobby') this.ears.lobby(m.people, m.left)
      else if (m.t === 'start') { clearTimeout(this.timer); this.begun = true; if (this.lag === Infinity) this.skew = m.now - performance.now(); this.ears.start(m) }
      else if (m.t === 'did') this.ears.did(m.list)
      else if (m.t === 'left') this.ears.left(m.id)
      else { this.close(); this.ears.over() }
    }
    this.ws.onclose = this.ws.onerror = () => this.lose()
  }
  /** The server's clock. */
  now(at = performance.now()) { return at + this.skew }
  get racing() { return this.begun && !this.done }
  private say(m: Say) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)) }
  did(list: Happening[]) { this.say({ t: 'did', list }) }
  place(id: number, tick: number, k: Kart, i: Input) { if (this.ws.readyState === 1 && this.ws.bufferedAmount < 4000) this.ws.send(pack(id, tick, k, i)) }
  close() { if (this.done) return; this.done = true; clearTimeout(this.timer); clearInterval(this.pinger); this.ws.close() }
  private lose() { if (this.done) return; this.close(); this.ears.lost() }
}
