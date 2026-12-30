/** Numbers that only change what the player sees. */
export type Look = {
  fov: number; fovTop: number; fovBoost: number
  dist: number; high: number; ahead: number
  /** How quickly the camera turns after the kart, and how much of a slide it shows from the side. */
  lag: number; swing: number
  shake: number; lean: number; lines: number
}
export const LOOK: Look = { fov: 68, fovTop: 14, fovBoost: 20, dist: 5.0, high: 2.15, ahead: 5, lag: 7, swing: 0.68, shake: 1.2, lean: 0.07, lines: 1.3 }
