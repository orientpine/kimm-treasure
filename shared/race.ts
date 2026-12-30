import { IDLE, spawn, speedOf, step, type Input, type Kart } from './kart'
import { STOPS } from './course'
import { feelOf } from './machines'

/** One machine on its way from the start to the finish. A ghost is another of these, driven beside it. */
export class Race {
  tick = 0
  k: Kart = spawn()
  input: Input = IDLE
  /** Tick on which it finished, or 0. */
  done = 0
  constructor(readonly nick: string, readonly kind: number) {}

  /** One sixtieth of a second. True when that brought it home. */
  advance() {
    this.tick++
    // home at last, it rolls to a stop
    step(feelOf(this.kind), this.k, this.done ? { ...IDLE, gas: this.tick - this.done > 40 && speedOf(this.k) > 1 ? -1 : 0 } : this.input)
    if (this.done || this.k.lap < STOPS.length) return false
    this.done = this.tick
    return true
  }
}
