import type { Race } from '../../shared/race'
import type { Track } from '../../shared/tracks'

/** Small map of the campus roads: the ways to the next stop stand out, with everyone on it. */
export class Chart {
  private g: CanvasRenderingContext2D; private roads: HTMLCanvasElement[]
  private at: (x: number, z: number) => [number, number]
  constructor(private c: HTMLCanvasElement, private t: Track) {
    const S = 260, xs = t.line.map(s => s.x), zs = t.line.map(s => s.z), x0 = Math.min(...xs), z0 = Math.min(...zs), wide = Math.max(...xs) - x0, tall = Math.max(...zs) - z0, k = (S - 32) / Math.max(wide, tall)
    c.width = c.height = S; this.g = c.getContext('2d')!
    this.at = (x, z) => [S / 2 + (x - x0 - wide / 2) * k, S / 2 + (z - z0 - tall / 2) * k]
    this.roads = t.legs.map((_, leg) => {
      const o = document.createElement('canvas'); o.width = o.height = S
      const g = o.getContext('2d')!; g.lineJoin = g.lineCap = 'round'
      const trace = (some: typeof t.ways, w: number, col: string) => { g.lineWidth = w; g.strokeStyle = col; for (const v of some) { g.beginPath(); for (let i = v.from; i <= v.to; i += 2) g.lineTo(...this.at(t.line[i].x, t.line[i].z)); g.lineTo(...this.at(t.line[v.to].x, t.line[v.to].z)); g.stroke() } }
      const mine = t.ways.filter(w => w.leg === leg)
      trace(t.ways, 13, 'rgba(8,16,32,.5)'); trace(t.ways, 5, 'rgba(255,255,255,.55)'); trace(mine, 10, '#35e6ff')
      return o
    })
  }
  draw(race: Race, me: number) {
    const g = this.g, leg = Math.max(0, race.find(me)?.k.lap ?? 0), end = this.t.legs[leg + 1]?.ways[0].from
    g.clearRect(0, 0, this.c.width, this.c.height); g.drawImage(this.roads[Math.min(leg, this.roads.length - 1)], 0, 0)
    if (end !== undefined) { const s = this.t.line[end], [x, y] = this.at(s.x, s.z); g.beginPath(); g.arc(x, y, 14 + (race.tick % 60) / 12, 0, 7); g.fillStyle = 'rgba(255,206,31,.9)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#14213a'; g.stroke() }
    for (const r of [...race.racers].sort((a, b) => Number(a.id === me) - Number(b.id === me))) { const [x, y] = this.at(r.k.x, r.k.z), mine = r.id === me; g.beginPath(); g.arc(x, y, mine ? 11 : 6, 0, 7); g.fillStyle = mine ? '#ff3b1f' : '#0d3f94'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke() }
  }
}
