import { Arena, type Rider } from './arena'
import { trackOf, unpackState, type Plan } from './duel'
import type { Pt } from './campus'
import { IDLE, wrap, type Input, type Kart } from './kart'

/** Seconds in which a difference to what the server says melts away, and the metres beyond which it is not worth hiding. */
const MELT = 0.12, FAR = 9
export type Seen = Rider & { x: number; z: number; a: number }

/**
 * A phone's own copy of the race. It drives everybody at once with what is known: this machine with what the thumb does, the others with what they last held.
 * When word comes from the server it goes back to that moment and drives on again to now, so that machines are where they are and not where they were, and pushing looks right on every screen.
 */
export class Mirror {
  readonly arena: Arena
  private mine: Rider
  private pressed = new Map<number, Input>()
  private held = new Map<number, Input>()
  /** Cars pushed away by the server's word. What this phone merely expects to have been pushed is only good until the next word. */
  private away: Set<number>
  private off = new Map<number, { x: number; z: number; a: number }>()
  /** Tick of the last word from the server, and how far this machine had to be moved for it, in metres. */
  heard = 0; moved = 0
  /** How everybody stood one tick ago, for drawing between two ticks. */
  readonly before = new Map<number, Kart>()

  constructor(plan: Plan, riders: { id: number; kind: number; slot: Pt }[], readonly me: number) {
    this.arena = new Arena(trackOf(plan), plan.blocks); this.away = new Set(plan.gone)
    for (const r of riders) { this.before.set(r.id, { ...this.arena.add(r.id, r.kind, r.slot).k }); this.off.set(r.id, { x: 0, z: 0, a: 0 }) }
    this.mine = this.arena.riders.find(r => r.id === me)!
  }
  get tick() { return this.arena.tick }

  /** One sixtieth of a second with what the thumb does now. */
  step(input: Input) {
    this.pressed.set(this.arena.tick + 1, input)
    this.pressed.delete(this.arena.tick - 600)
    return this.drive()
  }
  private drive() {
    const t = this.arena.tick + 1
    for (const r of this.arena.riders) this.before.set(r.id, { ...r.k })
    for (const r of this.arena.riders) r.input = r === this.mine ? (this.pressed.get(t) ?? IDLE) : (this.held.get(r.id) ?? IDLE)
    return this.arena.step()
  }
  /** What was pressed lately, for telling the server. */
  recent(many: number) { const from = Math.max(1, this.arena.tick - many + 1), list: Input[] = []; for (let t = from; t <= this.arena.tick; t++) list.push(this.pressed.get(t) ?? IDLE); return { from, list } }

  /** Takes the server's word. Returns the cars that turn out to have been pushed away. */
  told(bytes: Uint8Array) {
    const s = unpackState(bytes), now = this.arena.tick, shoved: number[] = []
    if (s.tick <= this.heard) return shoved
    this.heard = s.tick
    const were = new Map(this.arena.riders.map(r => [r.id, { x: r.k.x, z: r.k.z, a: r.k.a }]))
    for (const q of s.list) {
      const r = this.arena.riders.find(o => o.id === q.id)
      if (!r) continue
      r.k = q.k; r.home = q.home; this.held.set(q.id, q.input)
    }
    this.arena.tick = s.tick
    const { gone } = this.arena.track.laid!
    gone.clear(); for (const id of this.away) gone.add(id)
    // a phone that fell behind the server has nothing to drive again: it simply takes over what it hears
    while (this.arena.tick < now) shoved.push(...this.drive().shoved)
    for (const r of this.arena.riders) {
      const w = were.get(r.id)!, o = this.off.get(r.id)!, dx = w.x - r.k.x, dz = w.z - r.k.z
      if (r === this.mine) this.moved = Math.hypot(dx, dz)
      o.x += dx; o.z += dz; o.a = wrap(o.a + wrap(w.a - r.k.a))
      if (Math.hypot(o.x, o.z) > FAR) o.x = o.z = o.a = 0
    }
    return shoved
  }
  /** Cars the server says are out of the way. */
  gone(cars: number[]) { for (const id of cars) { this.away.add(id); this.arena.track.laid!.gone.add(id) } }
  /** Lets differences melt; call once for each picture. */
  settle(dt: number) { const k = Math.exp(-dt / MELT); for (const o of this.off.values()) { o.x *= k; o.z *= k; o.a *= k } }
  /** How far from the truth a machine is drawn right now. */
  shift(id: number) { return this.off.get(id)! }
}
