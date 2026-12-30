/** How much a slow line shows: four computers race through the server over lines with a delay, now and then stalling as if a packet got lost. bun tools/lag.ts <round trip ms> <stalls in a hundred words> [seed]. Prints how far this machine and the others jumped, in cm. */
import { AGAIN, BEHIND, packInputs, PRESS_EVERY, type Hear } from '../shared/duel'
import { feelOf } from '../shared/machines'
import { Mirror } from '../shared/mirror'
import { pilot } from '../shared/pilot'
import { Ways } from '../shared/way'
import { Duels, type Line } from '../server/duels'
import { plan } from '../server/layout'

const [rtt = 150, loss = 5, start = 1] = process.argv.slice(2).map(Number)
let seed = start * 7919 + 13, now = 0
const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647, MS = 1000 / 60
/** Words arrive in order; one that got lost holds up all behind it until it is sent again. */
const wire = <T,>() => { const q: { at: number; m: T }[] = []; let last = 0; return { send: (m: T) => { last = Math.max(last, now + rtt / 2 + luck() * rtt * 0.15 + (luck() < loss / 100 ? 200 + rtt : 0)); q.push({ at: last, m }) }, take: () => { const out: T[] = []; while (q.length && q[0].at <= now) out.push(q.shift()!.m); return out } } }
const duels = new Duels(() => plan(luck), () => now, luck)
const phones = Array.from({ length: 4 }, (_, i) => ({ up: wire<string | Uint8Array>(), down: wire<string | Uint8Array>(), line: null as unknown as Line, kind: (i * 3 + start) % 8, mirror: null as Mirror | null, go: 0, ways: null as Ways | null, you: -1, code: '', sway: 0, own: [] as number[], others: [] as number[], shown: new Map<number, number[]>() }))
for (const p of phones) p.line = duels.line(m => p.down.send(typeof m === 'string' ? m : Uint8Array.from(m)), () => {})
const say = (p: (typeof phones)[number], m: object) => p.up.send(JSON.stringify(m))
say(phones[0], { t: 'open', nick: '하나', kind: phones[0].kind })
let entered = false, over = false, ended = 0, asked = false
for (let step = 0; !over && step < 60 * 300; step++) {
  now += MS
  for (const p of phones) for (const m of p.up.take()) duels.message(p.line, m)
  duels.step()
  for (const p of phones) {
    for (const m of p.down.take()) {
      if (typeof m !== 'string') { if (p.mirror) { p.mirror.told(m); if (p.mirror.tick > 60) p.own.push(p.mirror.moved) } continue }
      const h: Hear = JSON.parse(m)
      if (h.t === 'room') { p.code = h.code; p.you = h.you; if (h.list.length === 4 && !asked) { asked = true; phones.forEach((q, i) => say(q, { t: 'set', nick: `이${i}`, kind: q.kind, ready: true })) } }
      if (h.t === 'plan') { p.mirror = new Mirror(h.plan, h.riders, p.you); p.go = h.go; const f = feelOf(p.kind); p.ways = new Ways(1, 1 / f.grass, f.ram, p.mirror.arena.track) }
      if (h.t === 'gone') for (const c of h.cars) p.mirror?.arena.track.laid!.gone.add(c)
      if (h.t === 'end' && ++ended === 4) over = true
    }
    if (p === phones[0] && p.code && !entered) { entered = true; for (const q of phones.slice(1)) say(q, { t: 'enter', room: p.code, nick: '벗', kind: q.kind }) }
    const w = p.mirror
    if (!w) continue
    // the phone's clock agrees with the server's to within a few ms
    const due = Math.floor((now - p.go) / MS), f = feelOf(p.kind)
    while (w.tick < due) {
      const me = w.arena.riders.find(r => r.id === p.you)!, i = pilot(p.ways!, f, me.k, w.arena.track)
      p.sway = p.sway * 0.9 + (luck() - 0.5) * 2
      w.step({ ...i, steer: Math.max(-15, Math.min(15, Math.round(i.steer + p.sway))) })
      if (w.tick % PRESS_EVERY === 0) { const r = w.recent(AGAIN); p.up.send(packInputs(r.from, r.list)) }
    }
    w.settle(MS / 1000)
    for (const r of w.arena.riders) if (r.id !== p.you && !r.home) {
      // unevenness of what is drawn: how much one step differs from the step before
      const o = w.shift(r.id), s = p.shown.get(r.id) ?? [], x = r.k.x + o.x, z = r.k.z + o.z
      if (s.length === 4) { const ax = x - 2 * s[2] + s[0], az = z - 2 * s[3] + s[1]; p.others.push(Math.hypot(ax, az)) }
      p.shown.set(r.id, s.length < 2 ? [x, z] : [s.length === 4 ? s[2] : s[0], s.length === 4 ? s[3] : s[1], x, z])
    }
  }
}
const q = (a: number[], f: number) => (a.sort((x, y) => x - y), a.length ? Math.round(a[Math.floor((a.length - 1) * f)] * 100) : -1), own = phones.flatMap(p => p.own), others = phones.flatMap(p => p.others)
console.log(JSON.stringify({ rtt, loss, behind: BEHIND, own: [q(own, 0.5), q(own, 0.95), q(own, 0.99), q(own, 1)], ownOver50: Math.round((own.filter(v => v > 0.5).length / own.length) * 1000) / 10, others: [q(others, 0.5), q(others, 0.95), q(others, 0.99)], words: own.length, over }))
