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
