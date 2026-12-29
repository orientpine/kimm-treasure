import { FEEL, type Feel } from '../../shared/kart'

/** Numbers that only change what the player sees. */
export type Look = {
  fov: number; fovTop: number; fovBoost: number
  dist: number; high: number; ahead: number
  /** How quickly the camera turns after the kart, and how much of a slide it shows from the side. */
  lag: number; swing: number
  shake: number; lean: number; lines: number
}
export const LOOK: Look = { fov: 68, fovTop: 14, fovBoost: 20, dist: 5.0, high: 2.15, ahead: 5, lag: 7, swing: 0.68, shake: 1.2, lean: 0.07, lines: 1.3 }

export type Style = { name: string; feel: Feel; look: Look }
/** Several ways to drive, compared side by side before one is chosen. */
const CALM: Look = { fov: 62, fovTop: 12, fovBoost: 14, dist: 5.4, high: 2.35, ahead: 5, lag: 6.5, swing: 0.55, shake: 1, lean: 0.05, lines: 1 }
const FIRST: Feel = { top: 25, accel: 15, grass: 0.58, turnSlow: 2.4, turnFast: 1.35, grip: 9, slide: 2.4, driftTurn: 1.25, driftSteer: 0.85, charge: [0.65, 1.4, 2.4], boost: [0.55, 1.0, 1.6], boostTop: 1.36, boostAccel: 46, hop: 3.2, trick: 0, guide: 0 }
export const styles: Record<string, Style> = {
  E: { name: '고른 것', feel: FEEL, look: LOOK },
  A: { name: '처음 값', feel: FIRST, look: CALM },
  B: { name: '빠르고 넓게', feel: { ...FIRST, top: 28, accel: 18, turnFast: 1.5, driftTurn: 1.35, boostTop: 1.4 }, look: { ...CALM, fov: 70, fovTop: 16, fovBoost: 18, dist: 4.9, high: 2.05, shake: 1.3, lines: 1.4 } },
  C: { name: '길게 미끄러짐', feel: { ...FIRST, slide: 1.5, driftTurn: 1.45, driftSteer: 1.05, charge: [0.5, 1.1, 1.9], boost: [0.6, 1.1, 1.8] }, look: { ...CALM, swing: 0.75, lean: 0.08 } },
  D: { name: '묵직하게', feel: { ...FIRST, top: 23, accel: 11, turnSlow: 2.0, turnFast: 1.15, grip: 6, slide: 2, hop: 2.4 }, look: { ...CALM, dist: 6.2, high: 2.7, lag: 4.6, shake: 0.7 } },
}
