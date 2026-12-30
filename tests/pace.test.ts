import { afterAll, beforeEach, expect, test } from 'bun:test'
import type { WebGLRenderer } from 'three'
import { cleanLoad } from '../server/loads'

const box = new Map<string, string>(), names = ['matchMedia', 'devicePixelRatio', 'requestAnimationFrame', 'document', 'location', 'localStorage', 'sessionStorage'] as const, was = names.map(n => Object.getOwnPropertyDescriptor(globalThis, n))
Object.assign(globalThis, { matchMedia: () => ({ matches: true }), devicePixelRatio: 3, requestAnimationFrame: () => 0, document: { hidden: false }, location: { hostname: '127.0.0.1', origin: '', search: '', pathname: '/kimm-kart-test/' }, localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) }, sessionStorage: { getItem: (k: string) => box.get(`s-${k}`) ?? null, setItem: (k: string, v: string) => box.set(`s-${k}`, v) } })
const { Governor } = await import('../src/quality')
afterAll(() => names.forEach((n, i) => (was[i] ? Object.defineProperty(globalThis, n, was[i]) : Reflect.deleteProperty(globalThis, n))))
beforeEach(() => box.clear())
const make = (even = true) => { let ratio = 0; const shadowMap = { enabled: true }, g = new Governor({ shadowMap, setPixelRatio: (r: number) => { ratio = r } } as unknown as WebGLRenderer, even); return { g, shadowMap, ratio: () => ratio, run: (...fps: number[]) => fps.forEach(f => g.second(f)) } }

test('a phone that keeps up is left alone, and one slow second changes nothing', () => {
  const { g, ratio, run } = make()
  run(60, 59, 44, 60, 60, 58)
  expect([g.level, g.half, ratio()]).toEqual([0, false, 1.5])
})

test('a phone that wavers gets fewer pixels, and only when nothing helps a steady 30', () => {
  const { g, ratio, run } = make()
  run(45, 45)
  expect([g.level, g.half]).toEqual([1, false])
  expect(ratio()).toBeLessThan(1.4)
  run(...Array(8).fill(44))
  expect([g.level, g.half]).toEqual([5, false])
  run(44, 44)
  expect(g.half).toBe(true)
  // now 30 is what it aims for, and it is content
  run(30, 30, 30, 30)
  expect(g.level).toBe(5)
})

test('a screen that shows 30 a second whatever is drawn keeps its sharp picture', () => {
  const { g, ratio, run } = make()
  run(...Array(12).fill(30))
  expect([g.hz, g.level, g.half, ratio()]).toEqual([30, 0, false, 1.5])
})

test('a look at the screen without drawing tells a phone that saves its battery from one that cannot keep up', () => {
  const see = (gap: number) => { const m = make(); m.g.probe(); let n = 0, now = 1000; while (m.g.watching((now += gap), false)) n++; return { ...m, n } }
  const saving = see(33.3)
  expect([saving.g.hz, saving.n]).toEqual([30, 15])
  saving.run(30, 30, 30, 30, 30, 30)
  expect(saving.g.level).toBe(0)
  const struggling = see(16.7)
  struggling.run(...Array(8).fill(30))
  expect([struggling.g.hz, struggling.g.level]).toEqual([60, 4])
  // a race that starts meanwhile is never kept waiting
  const g = make().g
  g.probe(); g.watching(1000, false)
  expect([g.watching(1016, true), g.watching(1033, true)]).toEqual([false, false])
})

test('one slow start does not hide a screen that gives 30, and everything given up comes back', () => {
  const { g, ratio, run } = make()
  run(12, 12, 30, 30, 30, 30, 30, 30)
  expect([g.hz, g.level, g.half, ratio()]).toEqual([30, 0, false, 1.5])
  // the next visit is not blurred by it either
  expect(make().ratio()).toBe(1.5)
})

test('a phone that starts saving its battery after the look gets its sharp picture back in the end', () => {
  const { g, ratio, run } = make()
  g.probe(); let now = 0; while (g.watching((now += 16.7), false));
  run(...Array(16).fill(30))
  expect([g.hz, g.level, ratio()]).toEqual([30, 0, 1.5])
})

test('slow seconds behind the menu do not blur a phone that drives evenly', () => {
  const { g, ratio } = make()
  for (let i = 0; i < 12; i++) g.second(40, false)
  // nor do two that only touch across the menu
  g.second(44); g.second(44, false); g.second(44)
  expect([g.level, ratio()]).toEqual([0, 1.5])
  // what the look at the screen found still reaches the canvas
  g.probe(); let now = 0; while (g.watching((now += 33.3), false));
  expect(g.second(30, false)).toBe(true)
  // and one that is slow on the road is still helped
  const slow = make(); slow.run(45, 45)
  expect(slow.g.level).toBe(1)
})

test('counted picture by picture, only the road tells how fast a phone is', () => {
  const drive = (steps: [ms: number, gap: number, racing: boolean, before?: (g: InstanceType<typeof Governor>, now: number) => void][]) => { box.clear(); const { g } = make(); let now = 1000; for (const [ms, gap, racing, before] of steps) { before?.(g, now); for (const end = now + ms; now < end;) g.picture((now += gap), racing) } return g.level }
  expect(drive([[6000, 45, false], [4000, 16.7, true], [6000, 45, false], [4000, 16.7, true]])).toBe(0)
  expect(drive([[4500, 45, true]])).toBe(2)
  // slow only while the graphics card starts over and just after
  expect(drive([[3000, 16.7, true], [1500, 45, true, g => g.ignore(Infinity)], [2800, 45, true, (g, now) => g.ignore(now + 3000)], [4000, 16.7, true]])).toBe(0)
  // coming back to the page in the middle of either does not end it early
  expect(drive([[3000, 16.7, true], [500, 45, true, g => g.ignore(Infinity)], [3000, 45, true, g => g.ignore()], [500, 45, true, (g, now) => g.ignore(now + 3000)], [2300, 45, true, g => g.ignore()], [4000, 16.7, true]])).toBe(0)
  // coming back alone hides nothing but the second under way
  expect(drive([[1500, 16.7, true], [6000, 45, true, g => g.ignore()]])).toBeGreaterThan(0)
  // and a phone that stays slow afterwards is still helped
  expect(drive([[1500, 45, true, g => g.ignore(Infinity)], [8000, 45, true, (g, now) => g.ignore(now + 3000)]])).toBeGreaterThan(0)
})

test('the treasure page counts every picture it draws', () => {
  const level = (gap: number) => { box.clear(); const { g } = make(false); let now = 1000; while (now < 8000) g.picture((now += gap)); return g.level }
  expect([level(16.7), level(22), level(45) > 0]).toEqual([0, 0, true])
})

test('the treasure page, which cannot leave pictures out, is only helped below 30', () => {
  const { g, run, shadowMap } = make(false)
  run(...Array(6).fill(45), 29, 29)
  expect([g.level, g.half]).toEqual([0, false])
  run(...Array(12).fill(20))
  // moving shadows are drawn anew every time there, so they are given up when nothing else helped
  expect([g.level, shadowMap.enabled]).toEqual([4, false])
  run(...Array(9).fill(20))
  expect([g.level, g.half]).toEqual([5, false])
})

test('the next visit starts one step better than the last one ended', () => {
  make().run(...Array(6).fill(45))
  expect(make().g.level).toBe(2)
})

test('only the numbers asked for are kept of a report', () => {
  const l = cleanLoad({ ms: 16.7, frames: 'many', nick: '누구', bins: [1, 2, 'x'], late: [{ ms: 40, what: 'move+stop' }, { ms: 50, what: '<b>누구</b>' }, null] })
  expect(l).toMatchObject({ ms: 16.7, frames: 0, bins: [1, 2, 0] })
  expect(l.late.map(h => h.what)).toEqual(['move+stop', '', ''])
  expect(JSON.stringify(l)).not.toContain('누구')
  expect(cleanLoad('x').late).toEqual([])
})
