import { MOVED, packInputs, type Hear, type Say } from '../../shared/duel'
import type { Input } from '../../shared/kart'

type Ears = { room: (m: Extract<Hear, { t: 'room' }>) => void; plan: (m: Extract<Hear, { t: 'plan' }>) => void; state: (b: Uint8Array) => void; gone: (cars: number[]) => void; end: () => void
  /** The line broke and is being mended, or stands again. */
  shaky: (now: boolean) => void
  /** It is over with this room, and why. */
  shut: (why: string) => void }
const GAPS = [300, 600, 1000, 2000, 3000], GIVE_UP_MS = 300_000

/** The line to a room of friends, for as long as one stays there. It mends itself and takes the old place again. */
export class Friends {
  private ws: WebSocket | null = null
  private seated = false; private done = false; private broke = 0; private tries = 0; private timer = 0; private pinger = 0
  private lag = Infinity; private skew = 0
  /** Machine, name and readiness last chosen, until the server has answered: told again when the line stands. */
  private wish: Extract<Say, { t: 'set' }> | null = null
  /** key: the place this page had before it was loaded anew; when that is gone, it comes in like anybody else. */
  constructor(private url: string, private hello: Say, private ears: Ears, private key = '') { this.open() }

  private open() {
    const ws = this.ws = new WebSocket(this.url), mine = () => ws === this.ws && !this.done
    ws.binaryType = 'arraybuffer'
    // a crowded tunnel may leave a line hanging instead of refusing it
    const slow = window.setTimeout(() => { if (mine() && ws.readyState === 0) ws.close() }, 6000)
    ws.onopen = () => {
      if (!mine()) return
      this.say(this.key ? { t: 'back', key: this.key, ...(this.wish ? { set: this.wish } : {}) } : this.hello)
      this.wake()
    }
    ws.onmessage = e => {
      if (!mine()) return
      if (typeof e.data !== 'string') return this.ears.state(new Uint8Array(e.data))
      const m: Hear = JSON.parse(e.data)
      if (m.t === 'pong') {
        const now = performance.now(), rtt = now - m.at
        // the quickest answer tells the server's clock best; it is forgotten slowly, because clocks drift
        this.lag += 0.5
        if (rtt <= this.lag) { this.lag = rtt; this.skew = m.now + rtt / 2 - now }
      } else if (m.t === 'room') { this.key = m.key; this.seated = true; const me = m.list.find(p => p.id === m.you); if (this.wish && me?.kind === this.wish.kind && (me.ready === this.wish.ready || me.raced)) this.wish = null; if (this.broke) { this.broke = this.tries = 0; this.ears.shaky(false) } this.ears.room(m) }
      else if (m.t === 'plan') this.ears.plan(m)
      else if (m.t === 'gone') this.ears.gone(m.cars)
      else if (m.t === 'end') this.ears.end()
      else if (this.key && !this.seated) { this.key = ''; this.say(this.hello) } else this.shut(m.why)
    }
    ws.onclose = e => {
      clearTimeout(slow)
      if (!mine()) return
      if (e.code === MOVED) return this.shut('다른 창에서 이 자리로 이어 달리고 있어요.')
      clearInterval(this.pinger)
      const now = performance.now()
      if (!this.broke) { this.broke = now; if (this.key) this.ears.shaky(true) }
      if (now - this.broke > (this.key ? GIVE_UP_MS : 15_000)) return this.shut('연결이 안 돼요. 신호를 확인하고 다시 해 주세요.')
      this.timer = window.setTimeout(() => { if (!this.done) this.open() }, GAPS[Math.min(this.tries++, GAPS.length - 1)])
    }
  }
  /** Compares the clocks afresh. While a phone sleeps its own clock may stand still, so nothing known from before holds. */
  wake() {
    this.lag = Infinity; clearInterval(this.pinger)
    let n = 0
    const ping = () => { this.say({ t: 'ping', at: performance.now() }); if (++n === 8) { clearInterval(this.pinger); this.pinger = window.setInterval(ping, 3000) } }
    this.pinger = window.setInterval(ping, 150); ping()
  }
  /** When something on the server's clock happens on this phone's. */
  local(at: number) { return at - this.skew }
  get delay() { return this.lag }
  say(m: Say) { if (m.t === 'set') this.wish = m; if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)) }
  press(from: number, list: Input[]) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 4000) this.ws.send(packInputs(from, list)) }
  /** For tests: pulls the plug. */
  cut() { this.ws?.close() }
  leave() { this.say({ t: 'bye' }); this.end() }
  private end() { this.done = true; clearInterval(this.pinger); clearTimeout(this.timer); this.ws?.close() }
  private shut(why: string) { if (this.done) return; this.end(); this.ears.shut(why) }
}
