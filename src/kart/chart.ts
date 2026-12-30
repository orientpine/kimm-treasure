import { campus, type Pt } from '../../shared/campus'
import { STOPS, type Stop } from '../../shared/course'
import type { Race } from '../../shared/race'
import { LOOK } from './look'
import { MARK } from './stops'

const S = 280, X0 = -300, Z0 = -375, SPAN = 632
/** Small map of the campus: roads, buildings, the next stop, and which way one is looking. */
export class Chart {
  private g: CanvasRenderingContext2D; private land = document.createElement('canvas')
  private at = ([x, z]: Pt): Pt => [((x - X0) / SPAN) * S, ((z - Z0) / SPAN) * S]
  constructor(c: HTMLCanvasElement) {
    c.width = c.height = this.land.width = this.land.height = S; this.g = c.getContext('2d')!
    const g = this.land.getContext('2d')!, k = S / SPAN, shape = (p: Pt[]) => { g.beginPath(); for (const q of p) g.lineTo(...this.at(q)) }
    g.lineJoin = g.lineCap = 'round'
    shape(campus.bound); g.closePath(); g.fillStyle = 'rgba(16,40,28,.62)'; g.fill()
    for (const r of campus.roads) { shape(r.pts); g.lineWidth = Math.max(4, r.w * k * 1.5); g.strokeStyle = '#eef2f6'; g.stroke() }
    for (const p of campus.parks) { shape(p.poly); g.closePath(); g.fillStyle = 'rgba(238,242,246,.7)'; g.fill() }
    for (const b of campus.buildings) { shape(b.poly); g.closePath(); g.fillStyle = '#8fa6c8'; g.fill() }
  }
  draw(race: Race, others: readonly Race[], stops: readonly Stop[] = STOPS) {
    const g = this.g, s = stops[race.k.lap]
    g.clearRect(0, 0, S, S); g.drawImage(this.land, 0, 0)
    stops.forEach((o, i) => { if (i <= race.k.lap) return; const [x, y] = this.at(o.at); g.beginPath(); g.arc(x, y, 5, 0, 7); g.globalAlpha = 0.6; g.fillStyle = MARK; g.fill(); g.globalAlpha = 1 })
    if (s) { const [x, y] = this.at(s.at); g.beginPath(); g.arc(x, y, LOOK.fovBoost ? 11 + (race.tick % 60) / 10 : 14, 0, 7); g.fillStyle = MARK; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke() }
    for (const ghost of others) { const [x, y] = this.at([ghost.k.x, ghost.k.z]); g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = '#7fb8ff'; g.fill() }
    // oneself is the brightest thing on the map: a glow to find it by, and an arrow big enough to tell which way it looks
    const [x, y] = this.at([race.k.x, race.k.z])
    g.beginPath(); g.arc(x, y, 25, 0, 7); g.fillStyle = 'rgba(255,226,61,.32)'; g.fill()
    g.save(); g.translate(x, y); g.rotate(-race.k.a); g.beginPath(); g.moveTo(21, 0); g.lineTo(-14, 14); g.lineTo(-7, 0); g.lineTo(-14, -14); g.closePath(); g.lineWidth = 7; g.strokeStyle = '#14213a'; g.stroke(); g.fillStyle = '#ffe23d'; g.fill(); g.restore()
  }
}
