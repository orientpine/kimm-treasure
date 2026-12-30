import { expect, test } from 'bun:test'
import { Beat } from '../src/kart/beat'

/** The largest difference, in ms, between two steps in a row. */
const uneven = (times: number[]) => { const d = times.slice(1).map((t, i) => t - times[i]); return Math.max(...d.slice(1).map((v, i) => Math.abs(v - d[i]))) }

test('times that wobble a few ms are drawn evenly, and never drift from the real clock', () => {
  const b = new Beat(), real: number[] = [], told: number[] = []
  let seed = 5
  for (let i = 0; i < 600; i++) { seed = (seed * 16807) % 2147483647; real.push(1000 + i * 33.4 + (seed / 2147483647 - 0.5) * 8); told.push(b.at(real[i], 33.3)) }
  expect(uneven(real)).toBeGreaterThan(8)
  expect(uneven(told.slice(20))).toBeLessThan(1)
  expect(Math.max(...told.map((t, i) => Math.abs(t - real[i])))).toBeLessThan(9)
})

test('a picture that was left out is caught up at once, and so is a long pause', () => {
  const b = new Beat()
  for (let i = 0; i < 50; i++) b.at(1000 + i * 16.7, 16.7)
  const before = b.at(1000 + 50 * 16.7, 16.7)
  expect(b.at(1000 + 53 * 16.7, 16.7) - before).toBeCloseTo(50.1, 0)
  expect(b.at(9000, 16.7)).toBe(9000)
})

test('a screen that turns to 120 in the middle of a race shows every moment once, and slower ones are left as they are', () => {
  let seed = 5
  const rough = (ms: number) => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * ms }
  const drawn = (gap: number, real: number, ms: number) => { const b = new Beat(), at: number[] = []; for (let i = 1; i <= 600; i++) { const t = b.at(1000 + i * real + rough(ms), gap); if (!b.again && i > 20) at.push(t) } return at.slice(1).map((t, i) => t - at[i]) }
  const quick = drawn(16.6, 8.33, 0.4)
  expect(quick.length).toBeLessThan(300)
  for (const step of quick) expect(Math.abs(step - 16.6)).toBeLessThan(2.5)
  // one that turns to 90 shows two moments for every three turns, and none of them twice
  const middling = drawn(16.6, 11.11, 0.4)
  expect(Math.abs(middling.length - 386)).toBeLessThan(12)
  expect(Math.min(...middling)).toBeGreaterThan(8.3)
  // nothing is left out on a screen that is as fast as it was thought to be, however unevenly it reports
  for (const [gap, real, ms] of [[16.6, 16.67, 2], [16.6, 16.67, 7], [33.3, 33.33, 6], [8.33, 8.33, 1]]) expect(drawn(gap, real, ms)).toHaveLength(579)
})
