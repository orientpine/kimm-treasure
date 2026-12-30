import type { Race } from '../../shared/race'
import type { Track } from '../../shared/tracks'

/** Small map of the whole course with everyone on it. */
export class Chart {
  private g: CanvasRenderingContext2D; private road: HTMLCanvasElement
  private at: (x: number, z: number) => [number, number]
  constructor(private c: HTMLCanvasElement, t: Track) {
    const S = 220, xs = t.line.map(s => s.x), zs = t.line.map(s => s.z), x0 = Math.min(...xs), z0 = Math.min(...zs), k = (S - 28) / Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0)
    c.width = c.height = S; this.g = c.getContext('2d')!
    this.at = (x, z) => [14 + (x - x0) * k, 14 + (z - z0) * k]
    this.road = document.createElement('canvas'); this.road.width = this.road.height = S
    const g = this.road.getContext('2d')!; g.lineJoin = 'round'
    for (const [w, col] of [[13, 'rgba(8,16,32,.55)'], [7, '#fff']] as const) { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); for (const s of t.line) g.lineTo(...this.at(s.x, s.z)); g.closePath(); g.stroke() }
  }
  draw(race: Race, me: number) {
    const g = this.g
    g.clearRect(0, 0, this.c.width, this.c.height); g.drawImage(this.road, 0, 0)
    for (const r of [...race.racers].sort((a, b) => Number(a.id === me) - Number(b.id === me))) { const [x, y] = this.at(r.k.x, r.k.z), mine = r.id === me; g.beginPath(); g.arc(x, y, mine ? 11 : 7, 0, 7); g.fillStyle = mine ? '#ff3b1f' : '#0d3f94'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke() }
  }
}
