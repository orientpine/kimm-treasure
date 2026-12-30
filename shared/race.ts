import { FEEL, IDLE, spawn, step, type Input, type Kart } from './kart'
import type { Track } from './tracks'

/** One machine on its way from the start to the finish. A ghost is another of these, driven beside it. */
export class Race {
  tick = 0
  k: Kart
  input: Input = IDLE
  /** Tick on which it finished, or 0. */
  done = 0
  constructor(readonly track: Track, readonly nick: string, readonly kind: number) { this.k = spawn(track, 0) }

  /** One sixtieth of a second. True when that brought it home. */
  advance() {
    this.tick++
    // behind the finish the road ends, so there it comes to a stop
    step(this.track, FEEL, this.k, this.done ? { ...this.input, fire: false, brake: this.input.brake || this.k.gone > this.track.length + 12 } : this.input)
    if (this.done || this.k.lap < this.track.laps) return false
    this.done = this.tick
    return true
  }
}
