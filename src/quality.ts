import type { WebGLRenderer } from 'three'
import { slot } from './net'

export type Tier = 'low' | 'mid' | 'high'

const phone = matchMedia('(pointer: coarse)').matches
const asked = new URLSearchParams(location.search).get('q')

export const quality = {
  phone,
  tier: (asked === 'low' || asked === 'mid' || asked === 'high' ? asked : phone ? 'mid' : 'high') as Tier,
}
/** still: shadows are taken once for the whole campus, because a phone spends a third of every frame drawing them again. */
export const settings = {
  low: { ratio: 1, shadow: 2048, reach: 45, nearTrees: 20, grass: 0, still: true },
  mid: { ratio: 1.5, shadow: 3072, reach: 60, nearTrees: 28, grass: 2400, still: true },
  high: { ratio: 2, shadow: 3072, reach: 95, nearTrees: 80, grass: 9000, still: false },
}[quality.tier]

const reached = slot('level4'), reachedOld = slot('level', () => sessionStorage)
/** Keeps the pictures coming evenly: fewer pixels first, then less grass, and when all of that is not enough every second picture is left out, because a steady 30 looks calmer than a wavering 45. */
export class Governor {
  level = 0; hz = 60; half = false
  /** Ms between two pictures of this screen when nothing at all is drawn; 0 until it has been looked at. */
  idle = 0
  private gaps: number[] | null = null; private at = 0
  /** Pictures shown a second, counted once a second. */
  fps = 60
  private frames = 0; private countedAt = 0; private told = false; private deafUntil = 0
  private slow = 0; private before: number[] = []; private changed = false
  private steps: (() => void)[]; private full: () => void

  /** even: aims for 60 and knows how to settle for 30. Otherwise only what falls below 30 is helped. */
  constructor(renderer: WebGLRenderer, private even = false) {
    const ratio = Math.min(devicePixelRatio, settings.ratio), scale = (k: number) => () => renderer.setPixelRatio(Math.max(0.6, ratio * k))
    const { grass, nearTrees } = settings
    this.full = () => { settings.grass = grass; settings.nearTrees = nearTrees; scale(1)() }
    this.full()
    const thin = () => { settings.grass = 0; settings.nearTrees *= even ? 0.75 : 0.6 }
    this.steps = even ? [scale(0.87), scale(0.75), thin, scale(0.64), scale(0.54)] : [scale(0.8), thin, scale(0.64), () => { renderer.shadowMap.enabled = false }, scale(0.5)]
    // one step better than last time: whatever slowed the phone down then may be gone, and the menu is long enough to find out
    const known = asked ? 0 : even ? Math.max(0, Math.min(Number(reached.get()) || 0, this.steps.length) - 1) : Math.min(Number(reachedOld.get()) || 0, this.steps.length)
    while (this.level < known) this.steps[this.level++]()
    if (!even) this.hz = 30
  }

  /** The screen itself gives no more than 30, so fewer pixels would only blur the picture. */
  private settle() { this.hz = 30; this.half = false; this.level = 0; this.slow = 0; this.before = []; this.changed = true; reached.set('0'); this.full() }
  /** Looks at the screen while the loading picture is still up, so that it is known before anybody can start. */
  async look() {
    this.probe()
    await new Promise<void>(done => { const turn = (now: number) => { if (this.watching(now, false)) requestAnimationFrame(turn); else done() }; requestAnimationFrame(turn) })
  }
  /** Asks for a look at the screen itself: a phone saving its battery shows 30 a second whatever is asked of it, and looks just like one that cannot keep up. */
  probe() { if (this.even) { this.gaps = []; this.at = 0 } }
  /** Fed at every turn of the screen. True while nothing may be drawn, which takes a quarter of a second behind the menu and never happens in a race. */
  watching(now: number, racing: boolean) {
    if (!this.gaps) return false
    if (racing) { this.gaps = null; return false }
    if (this.at) this.gaps.push(now - this.at)
    this.at = now
    if (this.gaps.length < 15) return true
    // the quicker ones tell what the screen can do; a slow one only tells that the phone was busy
    this.idle = this.gaps.sort((a, b) => a - b)[4]
    this.gaps = null
    if (this.idle > 27) { if (this.hz !== 30 || this.level) this.settle() }
    else if (this.hz !== 60) { this.hz = 60; this.half = false; this.slow = 0; this.before = [] }
    return false
  }

  /** Fed at every picture; true when the canvas has to be resized. racing: see second. */
  picture(now: number, racing = true) {
    const counts = racing && now > this.deafUntil
    // the second in which a race begins or ends belongs to neither side
    if (!this.countedAt || counts !== this.told) { this.told = counts; this.countedAt = now; this.frames = 0 }
    this.frames++
    if (now - this.countedAt <= 1000) return false
    this.fps = (this.frames * 1000) / (now - this.countedAt); this.frames = 0; this.countedAt = now
    return this.second(this.fps, counts)
  }
  /** What happens up to then, and the second under way, says nothing about how fast this phone is. Without a time only that second, and whatever is already being ignored stays so. */
  ignore(until = this.deafUntil) { this.deafUntil = until; this.countedAt = 0; this.frames = 0 }
  /** Fed once a second; true when the canvas has to be resized. racing: behind the menu pictures are unpacked, sent and left out, which says nothing about how fast the phone is. */
  second(fps: number, racing = true) {
    if (this.changed) { this.changed = false; return true }
    if (!racing) { this.slow = 0; return false }
    const goal = this.half ? 30 : this.hz
    this.slow = fps < (this.even ? goal * 0.93 : 30) && !document.hidden ? this.slow + 1 : 0
    if (this.slow < (this.even ? 2 : 3) || (this.even && asked)) return false
    this.slow = 0
    this.before.push(fps)
    // the last steps down gained not a frame, right at 30: the screen itself is the limit, so the pixels come back. A phone known to show 60 gets all its steps first
    const last = this.before.slice(-3)
    if (this.even && this.hz > 30 && last.length > 2 && last.every(v => v > 28.5 && v < 31.5) && (!this.idle || this.level === this.steps.length)) { this.settle(); this.changed = false; return true }
    if (this.level < this.steps.length) { this.steps[this.level++](); (this.even ? reached : reachedOld).set(String(this.level)); return true }
    if (this.even && this.hz > 30) this.half = true
    return false
  }
}
