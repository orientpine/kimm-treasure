/** How a thumb becomes steering. slack: sideways part of a push that still counts as straight on, because a thumb swings in an arc; soft: how much of the answer to a small push is taken away and given to a big one. */
export const STICK = { slack: 0.14, soft: 0.35, full: 0.9 }
const q = (v: number) => Math.max(-15, Math.min(15, Math.round(v * 15)))

/** Thumb travel to the right and upwards, 1 being the rim. Anything but a clear pull downwards keeps driving, so a thumb that turns hard does not lose the gas. */
export const stick = (x: number, y: number) => {
  const l = Math.sqrt(x * x + y * y)
  if (l < 0.14) return { steer: 0, gas: 0 }
  // each way on its own: a thumb that has slid far forward still steers as much as one at the rim
  const t = Math.max(-1, Math.min(1, x)), u = Math.max(-1, Math.min(1, y)), s = Math.min(1, Math.max(0, (Math.abs(t) - STICK.slack) / (STICK.full - STICK.slack)))
  return { steer: q(Math.sign(t) * (s * (1 - STICK.soft) + s * s * STICK.soft)), gas: u < -0.42 ? -1 : u > -0.25 ? 1 : 0 }
}
/** Steering for an arrow key held for so many seconds: a tap turns a little, holding it turns more and more. */
export const PRESS = { tap: 0.6, grow: 0.2 }
export const press = (side: number, held: number) => q(side * (PRESS.tap + (1 - PRESS.tap) * Math.min(1, held / PRESS.grow)))
