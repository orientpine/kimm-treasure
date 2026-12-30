import { expect, test } from 'bun:test'
import { Arena } from '../shared/arena'
import { packState, trackOf } from '../shared/duel'
import { IDLE, speedOf } from '../shared/kart'
import { FIRST } from '../shared/laid'
import { feelOf } from '../shared/machines'
import { Mirror } from '../shared/mirror'
import { pilot } from '../shared/pilot'
import { Ways } from '../shared/way'
import { plan } from '../server/layout'

const luck = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const course = { ...plan(luck(4)) }, short = { ...course, blocks: [], stops: course.stops.slice(0, 1) }
const riders = [0, 1].map(id => ({ id, kind: 1, slot: short.slots[id] }))
const both = () => { const server = new Arena(trackOf(short), []); for (const r of riders) server.add(r.id, r.kind, r.slot); const phone = new Mirror(short, riders, 0), f = feelOf(1), ways = new Ways(2, 1 / f.grass, f.ram, phone.arena.track), me = () => phone.arena.riders.find(r => r.id === 0)!; return { server, phone, me, drive: () => phone.step(pilot(ways, f, me().k, phone.arena.track)) } }

test('a phone that drove home while the line was down is put back in front of the finish, and drives on from there', () => {
  const { server, phone, me, drive } = both()
  // the server hears everything until shortly before the finish, then nothing for a while
  while (!me().home) { drive(); if (Math.hypot(me().k.x - short.stops[0].at[0], me().k.z - short.stops[0].at[1]) > 60) { server.riders[0].input = me().input; server.step() } }
  server.riders[0].input = IDLE
  while (server.tick < phone.tick - 20) server.step()
  expect(server.riders[0].home).toBe(0)
  phone.told(packState(server.tick, server.riders))
  expect(phone.moved).toBeGreaterThan(5)
  expect(me().home).toBe(0)
  for (let t = 0; t < 60 * 30 && !me().home; t++) drive()
  expect(me().home).toBeGreaterThan(0)
})

test('news that comes twice or late changes nothing, and what was pressed since is driven again', () => {
  const { server, phone, me, drive } = both()
  for (let t = 0; t < 200; t++) drive()
  for (let t = 1; t <= 180; t++) { server.riders[0].input = phone.recent(200).list[t - 1]; server.step() }
  const word = packState(server.tick, server.riders), early = packState(20, server.riders)
  phone.told(word)
  expect([phone.tick, phone.heard]).toEqual([200, 180])
  // the server went the same way, so there is nothing to correct
  expect(phone.moved).toBeLessThan(0.05)
  expect(speedOf(me().k)).toBeGreaterThan(10)
  const at = { ...me().k }
  phone.told(word); phone.told(early)
  expect(me().k).toEqual(at)
})

test('a car this phone wrongly took for pushed away stands again with the next word; one the server took away stays away', () => {
  const laid = { ...short, blocks: [{ kind: 'car' as const, x: 0, z: 0, a: 0, long: 0 }, { kind: 'car' as const, x: 9, z: 0, a: 0, long: 0 }] }, phone = new Mirror(laid, riders, 0), server = new Arena(trackOf(laid), laid.blocks), { gone } = phone.arena.track.laid!
  for (const r of riders) server.add(r.id, r.kind, r.slot)
  gone.add(FIRST); phone.gone([FIRST + 1])
  for (let t = 0; t < 20; t++) phone.step(IDLE)
  for (let t = 0; t < 8; t++) server.step()
  phone.told(packState(server.tick, server.riders))
  expect([gone.has(FIRST), gone.has(FIRST + 1)]).toEqual([false, true])
})
