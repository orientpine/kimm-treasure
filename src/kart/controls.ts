import { IDLE, type Input } from '../../shared/kart'

/** Finger travel, in px, from straight ahead to full lock. */
const REACH = 46
const q = (v: number) => Math.max(-15, Math.min(15, Math.round(v * 15)))

/** When it happened, on the clock the frames use; an odd clock falls back to now. */
const moment = (e: Event) => { const now = performance.now(); return e.timeStamp > now - 500 && e.timeStamp <= now ? e.timeStamp : now }

/** Two thumbs: left half steers from wherever it lands, right half drifts, and two buttons beside it light a booster and use the item. Keys on a computer. */
export class Controls {
  private keys = new Set<string>()
  private steer: { id: number; x: number } | null = null
  private drift = new Set<number>()
  /** Fingers resting on one of the two buttons. */
  private busy = new Set<number>()
  private turn = 0
  /** Every change with the moment it happened, so a phone that draws 30 frames a second loses nothing against one that draws 120. */
  private log: (Input & { at: number })[] = [{ ...IDLE, at: 0 }]
  /** When the item and the booster were asked for. */
  private taps = { use: [] as number[], fire: [] as number[] }

  constructor(private wheel: HTMLElement, private pad: HTMLElement, private buttons: { use: HTMLElement; fire: HTMLElement }, area: HTMLElement) {
    window.addEventListener('keydown', e => { if (e.repeat) return; this.keys.add(e.code); if (/Shift|KeyX/.test(e.code)) this.taps.use.push(moment(e)); if (/ArrowUp|KeyW/.test(e.code)) this.taps.fire.push(moment(e)); if (/Arrow|Space/.test(e.code)) e.preventDefault(); this.note(e) })
    window.addEventListener('keyup', e => { this.keys.delete(e.code); this.note(e) })
    const clear = (e: Event) => { this.keys.clear(); this.steer = null; this.turn = 0; this.drift.clear(); this.busy.clear(); this.note(e) }
    window.addEventListener('blur', clear); document.addEventListener('visibilitychange', clear)
    area.addEventListener('touchstart', e => {
      e.preventDefault()
      for (const t of e.changedTouches) {
        // some browsers name fingers that were already down as well
        if (t.identifier === this.steer?.id || this.drift.has(t.identifier) || this.busy.has(t.identifier)) continue
        // a thumb is wider than it thinks: the nearer button gets it
        const [near] = (['use', 'fire'] as const).map(what => { const b = this.buttons[what].getBoundingClientRect(); return { what, far: b.width ? Math.hypot(t.clientX - b.x - b.width / 2, t.clientY - b.y - b.height / 2) / b.width : 9 } }).sort((a, b) => a.far - b.far)
        if (near.far < 0.72) { this.busy.add(t.identifier); this.taps[near.what].push(moment(e)); this.buttons[near.what].classList.add('down') }
        else if (t.clientX < innerWidth * 0.5) { if (!this.steer) { this.steer = { id: t.identifier, x: t.clientX }; this.turn = 0 } }
        else this.drift.add(t.identifier)
      }
      this.note(e)
    }, { passive: false })
    area.addEventListener('touchmove', e => {
      e.preventDefault()
      for (const t of e.changedTouches) if (t.identifier === this.steer?.id) {
        const d = (t.clientX - this.steer.x) / REACH
        // the resting point follows a thumb that went too far, so turning back answers at once
        if (Math.abs(d) > 1.25) this.steer.x = t.clientX - Math.sign(d) * 1.25 * REACH
        this.turn = Math.max(-1, Math.min(1, d))
      }
      this.note(e)
    }, { passive: false })
    const up = (e: TouchEvent) => { for (const t of e.changedTouches) { if (t.identifier === this.steer?.id) { this.steer = null; this.turn = 0 } this.drift.delete(t.identifier); this.busy.delete(t.identifier) } if (!this.busy.size) for (const b of Object.values(this.buttons)) b.classList.remove('down'); this.note(e) }
    area.addEventListener('touchend', up); area.addEventListener('touchcancel', up)
  }
  private note(e: Event) {
    (this.wheel.firstElementChild as HTMLElement).style.transform = `translateX(${this.turn * 38}px)`
    this.pad.classList.toggle('on', this.drift.size > 0)
    const k = (...c: string[]) => c.some(x => this.keys.has(x)), keys = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0)
    // a gentle curve near the middle makes small corrections easy on glass
    const t = this.turn, soft = Math.sign(t) * (Math.abs(t) * 0.55 + t * t * 0.45)
    this.log.push({ steer: q(keys || soft), drift: k('Space', 'KeyZ') || this.drift.size > 0, brake: k('ArrowDown', 'KeyS'), use: false, fire: false, at: moment(e) })
  }
  /** What was being pressed at that moment. Call with rising times. */
  read(at: number): Input {
    while (this.log.length > 1 && this.log[1].at <= at) this.log.shift()
    const asked = (what: 'use' | 'fire') => { const q = this.taps[what], yes = q.length > 0 && q[0] <= at; if (yes) q.length = 0; return yes }
    const { steer, drift, brake } = this.log[0]
    return { steer, drift, brake, use: asked('use'), fire: asked('fire') }
  }
}
