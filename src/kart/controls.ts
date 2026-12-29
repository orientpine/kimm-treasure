import type { Input } from '../../shared/kart'

/** Finger travel, in px, from straight ahead to full lock. */
const REACH = 46
const q = (v: number) => Math.max(-15, Math.min(15, Math.round(v * 15)))

/** Two thumbs: left half steers from wherever it lands, right half drifts, the small button above uses the item. Keys on a computer. */
export class Controls {
  private keys = new Set<string>()
  private steer: { id: number; x: number } | null = null
  private drift = new Set<number>()
  private item = new Set<number>()
  private turn = 0; private tapped = false

  constructor(private wheel: HTMLElement, private pad: HTMLElement, private button: HTMLElement, area: HTMLElement) {
    window.addEventListener('keydown', e => { if (e.repeat) return; this.keys.add(e.code); if (/Shift|KeyX/.test(e.code)) this.tapped = true; if (/Arrow|Space/.test(e.code)) e.preventDefault() })
    window.addEventListener('keyup', e => this.keys.delete(e.code))
    const clear = () => { this.keys.clear(); this.steer = null; this.drift.clear(); this.item.clear(); this.show() }
    addEventListener('blur', clear); document.addEventListener('visibilitychange', clear)
    area.addEventListener('touchstart', e => {
      e.preventDefault()
      for (const t of e.changedTouches) {
        const b = this.button.getBoundingClientRect(), onItem = b.width > 0 && Math.hypot(t.clientX - b.x - b.width / 2, t.clientY - b.y - b.height / 2) < b.width * 0.75
        if (onItem) { this.item.add(t.identifier); this.tapped = true }
        else if (t.clientX < innerWidth * 0.5) { this.steer = { id: t.identifier, x: t.clientX }; this.turn = 0 }
        else this.drift.add(t.identifier)
      }
      this.show()
    }, { passive: false })
    area.addEventListener('touchmove', e => {
      e.preventDefault()
      for (const t of e.changedTouches) if (t.identifier === this.steer?.id) {
        const d = (t.clientX - this.steer.x) / REACH
        // the resting point follows a thumb that went too far, so turning back answers at once
        if (Math.abs(d) > 1.25) this.steer.x = t.clientX - Math.sign(d) * 1.25 * REACH
        this.turn = Math.max(-1, Math.min(1, d))
      }
      this.show()
    }, { passive: false })
    const up = (e: TouchEvent) => { for (const t of e.changedTouches) { if (t.identifier === this.steer?.id) { this.steer = null; this.turn = 0 } this.drift.delete(t.identifier); this.item.delete(t.identifier) } this.show() }
    area.addEventListener('touchend', up); area.addEventListener('touchcancel', up)
  }
  private show() {
    (this.wheel.firstElementChild as HTMLElement).style.transform = `translateX(${this.turn * 38}px)`
    this.pad.classList.toggle('on', this.drift.size > 0)
  }
  read(): Input {
    const k = (...c: string[]) => c.some(x => this.keys.has(x)), keys = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0)
    // a gentle curve near the middle makes small corrections easy on glass
    const t = this.turn, soft = Math.sign(t) * (Math.abs(t) * 0.55 + t * t * 0.45), use = this.tapped
    this.tapped = false
    return { steer: q(keys || soft), drift: k('Space', 'KeyZ') || this.drift.size > 0, brake: k('ArrowDown', 'KeyS'), use }
  }
}
