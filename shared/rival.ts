import { FEEL, speedOf } from './kart'
import { pilot, type Nature } from './pilot'
import type { Race, Racer } from './race'

export const RIVALS = ['볼트', '너트', '기어', '베어링', '피스톤', '스프링', '용접왕', '크레인', '모터', '도르래', '렌치', '드릴']
export const natureOf = (id: number): Nature => ({ way: leg => (id * 5 + leg * 3) % 3, line: ((id * 7) % 5 - 2) * 1.25, skill: 0.4 + ((id * 13) % 10) * 0.06 })

/** How far a rival should move over so as not to drive into whoever is just ahead of it or beside it. */
const ROOM = 2.2, SEES = 10, BESIDE = 2.8
const aside = (race: Race, r: Racer) => {
  const at = (o: Racer) => { const s = race.track.line[o.k.at]; return (o.k.x - s.x) * -s.dz + (o.k.z - s.z) * s.dx }, mine = at(r)
  let move = 0
  for (const o of race.racers) {
    const gap = o.k.gone - r.k.gone
    if (o === r || gap < -BESIDE || gap > SEES || Math.abs(o.k.x - r.k.x) + Math.abs(o.k.z - r.k.z) > SEES * 1.5) continue
    const off = mine - at(o), close = ROOM - Math.abs(off)
    if (close > 0) move += (off > 0 || (off === 0 && r.id > o.id) ? close : -close) * (gap > BESIDE ? 1 - (gap - BESIDE) / (SEES - BESIDE) : 1)
  }
  return Math.max(-3, Math.min(3, move * 1.4))
}

/** Drives one computer rival for this tick. It waits for people who fell behind and tries harder when it is behind itself, but never breaks the rules of driving. */
export const drive = (race: Race, r: Racer, people: (id: number) => boolean) => {
  const human = Math.max(-Infinity, ...race.racers.filter(o => people(o.id)).map(o => o.k.gone)), lead = Number.isFinite(human) ? r.k.gone - human : 0, who = natureOf(r.id)
  r.input = pilot(race.track, FEEL, r.k, { way: who.way, line: who.line, skill: lead > 14 ? 0 : lead < -45 ? 1 : who.skill, aside: aside(race, r) })
  // ahead of everyone by a good margin: ease off
  if (lead > 30 && speedOf(r.k) > FEEL.top * 0.88) r.input.brake = true
  if (!r.item || (race.tick + r.id * 37) % 75) return
  const near = (from: number, to: number) => race.racers.some(o => { const d = o.k.gone - r.k.gone; return o !== r && d > from && d < to })
  r.input.use = r.item === 'jet' || r.item === 'magnet' ? r.k.drift === 0 : r.item === 'dirt' ? near(-30, -3) : r.item === 'cone' ? near(6, 45) : near(-25, 25)
}
