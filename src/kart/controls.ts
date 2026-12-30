import { IDLE, type Input } from '../../shared/kart'
import { press, stick } from './stick'

/** Finger travel, in px, from the middle of the stick to its edge. */
const REACH = 50

/** When it happened, on the clock the frames use; an odd clock falls back to now. */
const moment = (e: Event) => { const now = performance.now(); return e.timeStamp > now - 500 && e.timeStamp <= now ? e.timeStamp : now }

/** Two thumbs: a stick appears wherever the left one lands and drives forwards, backwards and round; the right half drifts, and the button beside it lights a booster. Keys on a computer. */
export class Controls {
  private keys = new Set<string>()
  private steer: { id: number; x: number; y: number } | null = null
  private drift = new Set<number>()
  /** Fingers resting on the booster button. */
  private busy = new Set<number>()
  private turn = 0; private lift = 0; private away = false
  /** Every change with the moment it happened, so a phone that draws 30 frames a second loses nothing against one that draws 120. */
  private log: (Input & { at: number; side: number; since: number })[] = [{ ...IDLE, at: 0, side: 0, since: 0 }]
  /** Which arrow is held, and since when. */
  private side = 0; private since = 0
  /** When a booster was asked for. */
  private taps: number[] = []

  constructor(private wheel: HTMLElement, private pad: HTMLElement, private button: HTMLElement, area: HTMLElement) {
    const inMenu = (e: Event) => e.target instanceof Element && e.target.closest('#menu:not([hidden])')
    // while driving, no key may press a button that was clicked before: held keys and letting go count too
    const own = (e: KeyboardEvent) => { if (/Arrow|Space/.test(e.code)) e.preventDefault() }
    window.addEventListener('keydown', e => { if (inMenu(e)) return; own(e); if (e.repeat) return; this.keys.add(e.code); if (/Shift|KeyE/.test(e.code)) this.taps.push(moment(e)); if (e.code === 'KeyR') this.back(); this.note(e) })
    window.addEventListener('keyup', e => { if (!inMenu(e)) own(e); this.keys.delete(e.code); this.note(e) })
    const clear = (e: Event) => { this.keys.clear(); this.steer = null; this.turn = this.lift = 0; this.drift.clear(); this.busy.clear(); this.note(e) }
    window.addEventListener('blur', clear); document.addEventListener('visibilitychange', clear)
    area.addEventListener('touchstart', e => {
      e.preventDefault()
      for (const t of e.changedTouches) {
        // some browsers name fingers that were already down as well
        if (t.identifier === this.steer?.id || this.drift.has(t.identifier) || this.busy.has(t.identifier)) continue
        // a thumb is wider than it thinks
        const b = this.button.getBoundingClientRect(), far = b.width ? Math.hypot(t.clientX - b.x - b.width / 2, t.clientY - b.y - b.height / 2) / b.width : 9
        if (far < 0.72) { this.busy.add(t.identifier); this.taps.push(moment(e)); this.button.classList.add('down') }
        else if (t.clientX < innerWidth * 0.5) { if (!this.steer) { this.steer = { id: t.identifier, x: t.clientX, y: t.clientY }; this.turn = this.lift = 0; this.wheel.style.left = `${t.clientX}px`; this.wheel.style.top = `${t.clientY}px`; this.wheel.classList.add('held') } }
        else this.drift.add(t.identifier)
      }
      this.note(e)
    }, { passive: false })
    area.addEventListener('touchmove', e => {
      e.preventDefault()
      for (const t of e.changedTouches) if (t.identifier === this.steer?.id) {
        const dx = t.clientX - this.steer.x, dy = t.clientY - this.steer.y, l = Math.hypot(dx, dy) / REACH
        // the middle follows a thumb that went too far, so turning back answers at once
        if (l > 1.15) { this.steer.x = t.clientX - (dx / l) * 1.15; this.steer.y = t.clientY - (dy / l) * 1.15; this.wheel.style.left = `${this.steer.x}px`; this.wheel.style.top = `${this.steer.y}px` }
        this.turn = dx / REACH / Math.max(1, l); this.lift = -dy / REACH / Math.max(1, l)
      }
      this.note(e)
    }, { passive: false })
    const up = (e: TouchEvent) => { for (const t of e.changedTouches) { if (t.identifier === this.steer?.id) { this.steer = null; this.turn = this.lift = 0; this.wheel.classList.remove('held') } this.drift.delete(t.identifier); this.busy.delete(t.identifier) } if (!this.busy.size) this.button.classList.remove('down'); this.note(e) }
    area.addEventListener('touchend', up); area.addEventListener('touchcancel', up)
  }
  private note(e: Event) {
    (this.wheel.firstElementChild as HTMLElement).style.transform = `translate(${this.turn * 40}px, ${-this.lift * 40}px)`
    this.pad.classList.toggle('on', this.drift.size > 0)
    const k = (...c: string[]) => Number(c.some(x => this.keys.has(x))), side = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), up = k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS')
    const thumb = stick(this.turn, this.lift), at = moment(e)
    if (side !== this.side) { this.side = side; this.since = at }
    this.log.push({ steer: thumb.steer, gas: up || thumb.gas, drift: k('Space') > 0 || this.drift.size > 0, fire: false, back: false, at, side, since: this.since })
  }
  /** Asks to be put back on the road. */
  back() { this.away = true }
  /** What was being pressed at that moment. Call with rising times. */
  read(at: number): Input {
    while (this.log.length > 1 && this.log[1].at <= at) this.log.shift()
    const fire = this.taps.length > 0 && this.taps[0] <= at
    if (fire) this.taps.length = 0
    const { steer, gas, drift, side, since } = this.log[0], back = this.away
    this.away = false
    return { steer: side ? press(side, (at - since) / 1000) : steer, gas, drift, fire, back }
  }
}
