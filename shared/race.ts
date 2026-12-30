import { cos, FEEL, follow, IDLE, sin, spawn, speedOf, step, TICK, type Input, type Kart } from './kart'
import { pilot } from './pilot'
import { on, type Track } from './tracks'

/** What a box can give. Weights by place: first number for the leader, last for whoever is at the back. */
export const ITEMS = {
  jet: { name: '압축 공기', luck: [2, 5] }, dirt: { name: '흙더미', luck: [5, 1] }, cone: { name: '안전콘', luck: [3, 4] }, magnet: { name: '전자석', luck: [0, 4] }, shield: { name: '보호막', luck: [4, 2] },
} as const
export type Item = keyof typeof ITEMS
const KINDS = Object.keys(ITEMS) as Item[]

const secs = (s: number) => Math.round(s / TICK)
const JET = 1.3, SHIELD = secs(7), PULL = secs(1.7), ROLL = secs(0.9), SPIN = 0.85, SAFE = secs(1.6), BOX_BACK = secs(4), DIRT_LAST = secs(20), CONE_LAST = secs(5), CONE_SPEED = 46
/** Where the two circles of a body sit, and how big they are, in metres. */
const LONG = 0.5, ROUND = 0.76, ENDS = [-1, 1]
const TRUST = 21, COAST = { line: 0, skill: 0 }

export type Racer = {
  id: number; nick: string; kind: number; k: Kart; input: Input
  item: Item | null
  /** Ticks left of: the item wheel turning, the shield, being untouchable after a hit, pulling with the magnet. */
  roll: number; shield: number; safe: number; pull: number
  /** Who the magnet is holding on to. */
  prey: number
  /** Tick on which the last lap ended, or 0. */
  done: number
  /** Tick of the last word from its owner, for karts driven elsewhere. */
  told: number
}
export type Trap = { id: number; kind: 'dirt' | 'cone'; by: number; x: number; y: number; z: number; at: number; off: number; born: number }
export type Box = { at: number; off: number; x: number; y: number; z: number; back: number }
/** Things others must be told about, or that make a noise. */
export type Happening = { t: 'took'; who: number; box: number } | { t: 'got'; who: number; item: Item } | { t: 'used'; who: number; item: Item; prey: number } | { t: 'laid'; trap: Trap } | { t: 'hit'; who: number; trap: number; by: number; saved: boolean } | { t: 'done'; who: number; tick: number }

const line = (t: Track, at: number, off: number) => { const s = t.line[at]; return { x: s.x - s.dz * off, y: s.y, z: s.z + s.dx * off } }

/** One race on one track. Whoever runs it moves only the karts it owns; the rest are put where their owners say they are. */
export class Race {
  tick = 0
  racers: Racer[] = []
  traps: Trap[] = []
  boxes: Box[]
  private seed: number
  private trapId = 0

  constructor(readonly track: Track, seed: number, readonly items = true, private owns: (id: number) => boolean = () => true) {
    this.seed = (seed % 2147483646) + 1
    this.boxes = items ? track.boxes.flatMap(at => [-0.62, -0.2, 0.2, 0.62].map(o => { const off = o * track.line[at].w; return { at, off, ...line(track, at, off), back: 0 } })) : []
  }
  private luck() { return ((this.seed = (this.seed * 16807) % 2147483647) - 1) / 2147483646 }

  join(id: number, nick: string, kind: number, slot: number) {
    const r: Racer = { id, nick, kind, k: spawn(this.track, slot), input: IDLE, item: null, roll: 0, shield: 0, safe: 0, pull: 0, prey: -1, done: 0, told: 0 }
    this.racers.push(r)
    return r
  }
  find(id: number) { return this.racers.find(r => r.id === id) }
  /** Best first: finished karts by their time, the others by how far they have come. */
  order() { return [...this.racers].sort((a, b) => (a.done || b.done ? (a.done || Infinity) - (b.done || Infinity) : b.k.gone - a.k.gone)) }
  place(id: number) { return this.order().findIndex(r => r.id === id) + 1 }

  private draw(r: Racer): Item {
    const back = this.racers.length > 1 ? (this.place(r.id) - 1) / (this.racers.length - 1) : 0.5
    const w = KINDS.map(k => ITEMS[k].luck[0] + (ITEMS[k].luck[1] - ITEMS[k].luck[0]) * back)
    let n = this.luck() * w.reduce((a, b) => a + b, 0)
    for (const [i, v] of w.entries()) if ((n -= v) < 0) return KINDS[i]
    return 'jet'
  }
  private ahead(r: Racer) {
    const o = this.order(), i = o.indexOf(r), p = o[i - 1]
    return p && !p.done && p.k.gone - r.k.gone < 70 ? p.id : -1
  }
  private hurt(r: Racer, trap: Trap, out: Happening[]) {
    const saved = r.shield > 0
    if (saved) r.shield = 0
    else { r.k.stun = SPIN; r.k.boost = 0; r.pull = 0 }
    r.safe = SAFE
    out.push({ t: 'hit', who: r.id, trap: trap.id, by: trap.by, saved })
  }

  private use(r: Racer, out: Happening[]) {
    const item = r.item!, k = r.k, cx = cos(k.a), cz = -sin(k.a)
    r.item = null
    let prey = -1
    if (item === 'jet') { k.boost = Math.max(k.boost, JET); k.spark = 3 }
    if (item === 'shield') r.shield = SHIELD
    if (item === 'magnet') { prey = this.ahead(r); if (prey < 0) { k.boost = Math.max(k.boost, JET * 0.6); k.spark = 2 } else { r.pull = PULL; r.prey = prey } }
    if (item === 'dirt' || item === 'cone') {
      const s = this.track.line[k.at], back = item === 'dirt' ? -2.6 : 2.4, x = k.x + cx * back, z = k.z + cz * back
      // ids carry their owner, so two machines never hand out the same one
      const trap: Trap = { id: r.id * 1000 + ++this.trapId, kind: item, by: r.id, x, y: s.y, z, at: k.at, off: (x - s.x) * -s.dz + (z - s.z) * s.dx, born: this.tick }
      this.traps.push(trap); out.push({ t: 'laid', trap: { ...trap } })
    }
    out.push({ t: 'used', who: r.id, item, prey })
  }

  /** Hands a kart to this machine, or takes it away. */
  own(owns: (id: number) => boolean) { this.owns = owns }

  /** Where the owner says its kart was at an earlier tick, brought forward to now. */
  put(id: number, k: Kart, input: Input, tick: number) {
    const r = this.find(id)
    if (!r || this.owns(id)) return
    r.k = k; r.input = input
    follow(this.track, k)
    r.told = tick
    const late = Math.min(60, this.tick - tick)
    for (let i = 1; i <= late; i++) this.guess(r, i)
  }
  /** Carries a kart on without word from its owner: a moment as it last steered, after that along the road. */
  private guess(r: Racer, silent: number) { step(this.track, FEEL, r.k, this.rest(r, silent > TRUST ? pilot(this.track, FEEL, r.k, COAST) : r.input)) }
  /** Nothing is used or lit any more; behind the finish the road ends, so there a kart comes to a stop. */
  private rest(r: Racer, i: Input): Input { return { ...i, use: false, fire: false, brake: i.brake || r.k.gone > this.track.length + 12 } }

  /** Something that happened on another machine. */
  told(e: Happening) {
    if (e.t === 'took') { const b = this.boxes[e.box]; if (b) b.back = this.tick + BOX_BACK; return }
    if (e.t === 'laid') {
      if (this.traps.some(o => o.id === e.trap.id)) return
      const trap = { ...e.trap }
      this.traps.push(trap)
      if (trap.kind === 'cone') for (let i = Math.min(60, this.tick - trap.born); i > 0; i--) this.roll(trap)
      return
    }
    const r = this.find(e.who)
    // the server may see a silent phone's kart home before the phone does; whoever says it first, it counts once
    if (e.t === 'done') { if (r && !r.done) r.done = e.tick; return }
    if (!r || this.owns(e.who)) return
    if (e.t === 'used' && e.item === 'shield') r.shield = SHIELD
    if (e.t === 'used' && e.item === 'magnet' && e.prey >= 0) { r.pull = PULL; r.prey = e.prey }
    if (e.t === 'hit') { this.remove(e.trap); r.shield = 0; r.safe = SAFE }
  }
  remove(id: number) { this.traps = this.traps.filter(t => t.id !== id) }

  /** One sixtieth of a second. */
  advance(): Happening[] {
    const out: Happening[] = [], t = this.track
    this.tick++
    for (const r of this.racers) {
      if (r.safe > 0) r.safe--
      if (r.shield > 0) r.shield--
      if (r.pull > 0) r.pull--
      const k = r.k
      // someone else's kart: carry on as it last steered until its owner says better
      if (!this.owns(r.id)) { this.guess(r, this.tick - r.told); continue }
      if (r.roll > 0 && --r.roll === 0) { r.item = this.draw(r); out.push({ t: 'got', who: r.id, item: r.item }) }
      if (r.input.use && r.item && k.stun <= 0 && !r.done) this.use(r, out)
      step(t, FEEL, k, r.done ? this.rest(r, r.input) : r.input)
      if (r.pull > 0) {
        const p = this.find(r.prey)
        if (p) { const dx = p.k.x - k.x, dz = p.k.z - k.z, l = Math.sqrt(dx * dx + dz * dz) + 0.01; if (l > 3.5) { k.vx += (dx / l) * 34 * TICK; k.vz += (dz / l) * 34 * TICK } else r.pull = 0 }
      }
      // someone else's magnet holds this kart back a little
      if (this.racers.some(o => o.pull > 0 && o.prey === r.id) && r.shield <= 0) { k.vx *= 1 - 0.55 * TICK; k.vz *= 1 - 0.55 * TICK }
      if (!r.done && k.lap >= t.laps) { r.done = this.tick; out.push({ t: 'done', who: r.id, tick: this.tick }) }
    }
    this.bump()
    for (const [i, b] of this.boxes.entries()) {
      if (b.back > this.tick) continue
      for (const r of this.racers) if (this.owns(r.id) && !r.done && Math.abs(r.k.x - b.x) < 1.5 && Math.abs(r.k.z - b.z) < 1.5 && r.k.y - b.y < 2.2) {
        b.back = this.tick + BOX_BACK
        out.push({ t: 'took', who: r.id, box: i })
        if (!r.item && !r.roll) r.roll = ROLL
        break
      }
    }
    for (const trap of [...this.traps]) {
      if (this.tick - trap.born > (trap.kind === 'dirt' ? DIRT_LAST : CONE_LAST)) { this.remove(trap.id); continue }
      if (trap.kind === 'cone') this.roll(trap)
      for (const r of this.racers) {
        if (!this.owns(r.id) || r.safe > 0 || r.done || (r.id === trap.by && this.tick - trap.born < 45)) continue
        const reach = trap.kind === 'dirt' ? 1.7 : 1.55
        if (Math.abs(r.k.x - trap.x) > reach || Math.abs(r.k.z - trap.z) > reach || r.k.y - trap.y > 1.4) continue
        this.hurt(r, trap, out); this.remove(trap.id)
        break
      }
    }
    return out
  }

  /** A thrown cone slides along the road and leans towards the next kart in its way. */
  private roll(c: Trap) {
    const t = this.track, gone = (at: number) => { const w = t.ways[t.owner[at]], l = t.legs[w.leg]; return l.start + ((at - w.from) / (w.to - w.from + 1)) * l.length }
    let left = CONE_SPEED * TICK, s = this.track.line[c.at], along = (c.x - s.x) * s.dx + (c.z - s.z) * s.dz + left
    for (let len = t.ways[t.owner[c.at]].step; along > len; len = t.ways[t.owner[c.at]].step) { along -= len; c.at = on(t, c.at, 1) }
    left = along; s = this.track.line[c.at]
    let best = 30, want = c.off
    for (const r of this.racers) { const d = gone(r.k.at) - gone(c.at); if (r.id !== c.by && d > 0 && d < best && Math.abs(r.k.x - c.x) + Math.abs(r.k.z - c.z) < 45) { best = d; const q = this.track.line[r.k.at]; want = (r.k.x - q.x) * -q.dz + (r.k.z - q.z) * q.dx } }
    const lean = 7 * TICK
    c.off += want - c.off > lean ? lean : want - c.off < -lean ? -lean : want - c.off
    c.off = Math.max(-s.edge, Math.min(s.edge, c.off))
    c.x = s.x + s.dx * left - s.dz * c.off; c.z = s.z + s.dz * left + s.dx * c.off; c.y = s.y
  }

  /** Karts push each other apart; a machine only moves its own. */
  private bump() {
    const rs = this.racers
    // a second round settles whoever the first one pushed into a third
    for (let round = 0; round < 2; round++) for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i].k, b = rs[j].k, reach = 2 * (LONG + ROUND), ox = b.x - a.x, oz = b.z - a.z
      if (ox * ox + oz * oz >= reach * reach || Math.abs(a.y - b.y) > 1.5) continue
      // roads are shared by karts on their way to different stops; those pass through each other
      if (Math.abs(a.lap - b.lap) > 1) continue
      // each body is two circles, one at the front and one at the back; the pair that is deepest in decides
      const ax = cos(a.a) * LONG, az = -sin(a.a) * LONG, bx = cos(b.a) * LONG, bz = -sin(b.a) * LONG
      let least = 4 * ROUND * ROUND, nx = 0, nz = 0
      for (const p of ENDS) for (const q of ENDS) {
        const dx = ox + bx * q - ax * p, dz = oz + bz * q - az * p, d2 = dx * dx + dz * dz
        if (d2 < least && d2 > 1e-9) { least = d2; nx = dx; nz = dz }
      }
      const d = Math.sqrt(nx * nx + nz * nz)
      if (!d) continue
      nx /= d; nz /= d
      const push = ROUND - d / 2, into = round ? 0 : (a.vx - b.vx) * nx + (a.vz - b.vz) * nz
      for (const [r, k, s] of [[rs[i], a, -1], [rs[j], b, 1]] as const) {
        if (!this.owns(r.id)) continue
        k.x += nx * push * s; k.z += nz * push * s
        if (into > 0) { k.vx += nx * into * 0.62 * s; k.vz += nz * into * 0.62 * s; k.hit = Math.max(k.hit, into) }
      }
    }
  }
}
export const paceOf = speedOf
