/** Races four computers at a time on made-up courses, pushing and all: bun tools/duels.ts [courses] [races on each] [seed] [weights and paces as JSON, to try]. Prints one line of JSON: how often each machine won, how long races took, who never got home and where. */
import { Arena, feelAmong, PACE, WEIGHT } from '../shared/arena'
import { campus, inPoly } from '../shared/campus'
import { speedOf } from '../shared/kart'
import { MACHINES } from '../shared/machines'
import { pilot } from '../shared/pilot'
import { Ways } from '../shared/way'
import { plan, trackOf } from '../server/layout'

const [courses = '4', races = '6', start = '1', weights] = process.argv.slice(2)
if (weights) { const [w, p] = JSON.parse(weights); Object.assign(WEIGHT, w); Object.assign(PACE, p) }
let seed = Number(start) * 7919 + 13
const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const won = MACHINES.map(() => 0), ran = MACHINES.map(() => 0), last = MACHINES.map(() => 0), times: number[] = [], lost: string[] = [], bad: string[] = []
let pushes = 0
for (let c = 0; c < Number(courses); c++) {
  const p = plan(luck), known = new Map<string, Ways>()
  for (let n = 0; n < Number(races); n++) {
    const track = trackOf(p), arena = new Arena(track, p.blocks), kinds = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => luck() - 0.5).slice(0, 4), slots = [...p.slots].sort(() => luck() - 0.5)
    const all = kinds.map((kind, i) => {
      const f = feelAmong(kind), key = `${f.grass} ${f.ram}`, ways = known.get(key) ?? new Ways(1, 1 / f.grass, f.ram, track)
      known.set(key, ways)
      // everybody has a hand of their own: some steer later and shakier than others
      return { r: arena.add(i, kind, slots[i]), f, ways, shake: 1 + luck() * 3, sway: 0, slow: 0 }
    })
    while (arena.tick < 60 * 240 && arena.riders.some(r => !r.home)) {
      for (const a of all) {
        const i = pilot(a.ways, a.f, a.r.k, track)
        a.sway = a.sway * 0.9 + (luck() - 0.5) * a.shake
        a.slow = speedOf(a.r.k) < 1.5 && a.r.k.still <= 0 ? a.slow + 1 : 0
        a.r.input = { ...i, steer: Math.max(-15, Math.min(15, Math.round(i.steer + a.sway))), back: a.slow % 90 === 89 }
      }
      arena.step()
      for (const r of arena.riders) { if (r.pushed === 0) pushes++; if (arena.tick % 10 === 0 && !r.home && (!inPoly(r.k.x, r.k.z, campus.bound) || campus.buildings.some(b => inPoly(r.k.x, r.k.z, b.poly)))) bad.push(`${r.k.x.toFixed(0)},${r.k.z.toFixed(0)}`) }
    }
    const order = [...arena.riders].sort((x, y) => (x.home || Infinity) - (y.home || Infinity))
    for (const r of order) { ran[r.kind]++; if (r.home) times.push(r.home / 60); else lost.push(`${MACHINES[r.kind].name} ${r.k.x.toFixed(0)},${r.k.z.toFixed(0)} ${r.k.lap}`) }
    if (order[0].home) won[order[0].kind]++
    last[order[3].kind]++
  }
}
console.log(JSON.stringify({ won, ran, last, times: times.map(t => Math.round(t)), lost, bad: bad.length, where: bad.slice(0, 3), pushes }))
