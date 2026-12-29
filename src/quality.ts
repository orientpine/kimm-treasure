import type { WebGLRenderer } from 'three'

export type Tier = 'low' | 'mid' | 'high'

const phone = matchMedia('(pointer: coarse)').matches
const asked = new URLSearchParams(location.search).get('q')

export const quality = {
  phone,
  tier: (asked === 'low' || asked === 'mid' || asked === 'high' ? asked : phone ? 'mid' : 'high') as Tier,
}
export const settings = {
  low: { ratio: 1, shadow: 1024, reach: 45, nearTrees: 35, grass: 0, robots: 5 },
  mid: { ratio: 1.6, shadow: 1536, reach: 60, nearTrees: 50, grass: 2600, robots: 8 },
  high: { ratio: 2, shadow: 3072, reach: 95, nearTrees: 90, grass: 9000, robots: 20 },
}[quality.tier]

const KEY = 'kimm-treasure-level'

/** Below 30 fps for three seconds in a row the picture gets cheaper, one step at a time, and stays that way for this visit. */
export class Governor {
  level = 0
  private slow = 0
  private steps: (() => void)[]

  constructor(renderer: WebGLRenderer) {
    const ratio = Math.min(devicePixelRatio, settings.ratio), scale = (k: number) => () => renderer.setPixelRatio(Math.max(0.6, ratio * k))
    scale(1)()
    this.steps = [
      scale(0.8),
      () => { settings.grass = 0; settings.nearTrees *= 0.6 },
      scale(0.64),
      () => { renderer.shadowMap.enabled = false; settings.robots = Math.min(4, settings.robots) },
      scale(0.5),
    ]
    const known = asked ? 0 : Number(sessionStorage.getItem(KEY) ?? 0)
    while (this.level < Math.min(known, this.steps.length)) this.steps[this.level++]()
  }

  /** Fed once a second; true when the canvas has to be resized. */
  second(fps: number) {
    this.slow = fps < 30 && !document.hidden ? this.slow + 1 : 0
    if (this.slow < 3 || this.level >= this.steps.length) return false
    this.slow = 0
    this.steps[this.level++]()
    sessionStorage.setItem(KEY, String(this.level))
    return true
  }
}
