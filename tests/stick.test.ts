import { expect, test } from 'bun:test'
import { press, stick } from '../src/kart/stick'

test('a push that is only a little crooked goes straight, a small one sideways turns a little, a full one turns fully', () => {
  expect(stick(0.12, 0.95)).toEqual({ steer: 0, gas: 1 })
  const small = stick(0.35, 0.8).steer, big = stick(0.7, 0.7).steer
  expect(small).toBeGreaterThan(0)
  expect(small).toBeLessThan(6)
  expect(big).toBeGreaterThan(small * 2)
  expect(stick(-1, 0.1).steer).toBe(-15)
})

test('turning hard keeps the gas on; only a clear pull down brakes, and a resting thumb does nothing', () => {
  expect(stick(1, -0.1).gas).toBe(1)
  expect(stick(0.1, -0.9).gas).toBe(-1)
  expect(stick(0.05, 0.05)).toEqual({ steer: 0, gas: 0 })
})

test('an arrow key turns a little when tapped and fully when held', () => {
  expect(press(1, 0)).toBeLessThan(11)
  expect(press(-1, 1)).toBe(-15)
})

test('a thumb that has slid far forward still steers and still drives', () => {
  expect(stick(0.9, 6)).toEqual({ steer: 15, gas: 1 })
  expect(stick(0.1, 6)).toEqual({ steer: 0, gas: 1 })
  expect(stick(-0.6, 4).steer).toBe(stick(-0.6, 0.8).steer)
})
