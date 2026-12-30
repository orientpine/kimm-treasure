/** Numbers that only change what the player sees. */
export type Look = {
  fov: number; fovTop: number; fovBoost: number
  dist: number; high: number; ahead: number
  /** How quickly the camera turns after the kart, and how much of a slide it shows from the side. */
  lag: number; swing: number
  shake: number; lean: number; lines: number
  /** How much of the smear a screen that gives 30 pictures gets. */
  smear: number
}
const FULL: Look = { fov: 68, fovTop: 14, fovBoost: 20, dist: 5.0, high: 2.15, ahead: 5, lag: 7, swing: 0.68, shake: 1.2, lean: 0.07, lines: 1.3, smear: 1 }
/** For whoever asked the phone for less motion: the camera follows and turns and does nothing else. No shaking, no leaning horizon, no widening view, no speed lines, no smear. Decided here alone, and again whenever the phone's answer changes. */
const STILL: Partial<Look> = { fovTop: 0, fovBoost: 0, shake: 0, lean: 0, lines: 0, smear: 0 }
export const LOOK: Look = { ...FULL }
const less = matchMedia('(prefers-reduced-motion: reduce)'), choose = () => { Object.assign(LOOK, FULL, less.matches ? STILL : null) }
less.addEventListener('change', choose); choose()
