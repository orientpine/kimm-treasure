import type { WebGLRenderer } from 'three'
import { ask } from '../net'
import type { Hitch, Load } from '../../shared/rules'

/** Upper ends, in ms, of the bins frames are counted in; the last bin takes the rest. */
const BINS = [9, 14, 18, 25, 35, 51, 100, Infinity], MAX_HITCHES = 40

/** Counts how evenly frames come on this device and what was going on whenever one was late. Numbers only, and only on the trial page. */
export class Perf {
  private bins = BINS.map(() => 0); private late: Hitch[] = []
  private work = 0; private frames = 0; private span = 0; private calls = 0; private triangles = 0
  private marks = new Set<string>(); private box: HTMLElement | null = null; private recent: number[] = []

  constructor(private renderer: WebGLRenderer, private state: () => { level: number; hz: number; idle: number; half: number }, visible: boolean) {
    if (visible) { this.box = document.body.appendChild(document.createElement('pre')); this.box.id = 'perf' }
  }
  /** Something that may cost a frame has just happened. */
  mark(what: string) { this.marks.add(what) }

  /** One drawn frame: ms since the last one, how much of that was our own work, and where on the campus it was. */
  frame(ms: number, work: number, x: number, z: number, tick: number) {
    const what = [...this.marks].join('+'), { render } = this.renderer.info
    this.marks.clear()
    if (ms > 2000) return
    this.bins[BINS.findIndex(b => ms <= b)]++
    this.frames++; this.span += ms; this.work += work; this.calls += render.calls; this.triangles += render.triangles
    if (ms > Math.max(28, (this.span / this.frames) * 1.7) && this.late.length < MAX_HITCHES) this.late.push({ ms: Math.round(ms), work: Math.round(work), x: Math.round(x), z: Math.round(z), tick, what })
    if (!this.box) return
    this.recent.push(ms); if (this.recent.length > 60) this.recent.shift()
    if (this.frames % 20 === 0) { const l = this.load(); this.box.textContent = `${(1000 / (this.recent.reduce((a, b) => a + b, 0) / this.recent.length)).toFixed(0)}장 / 화면 ${l.hz}${l.half ? ' 절반' : ''}\n계산 ${l.work}ms\n배율 ${l.ratio} 단계 ${l.level}\n호출 ${l.calls}\n삼각형 ${Math.round(l.triangles / 1000)}k\n늦은 장 ${this.late.length}` }
  }
  load(): Load {
    const { memory } = this.renderer.info, n = Math.max(1, this.frames), tenth = (v: number) => Math.round(v * 10) / 10
    return { wide: innerWidth, tall: innerHeight, dpr: tenth(devicePixelRatio), ratio: Math.round(this.renderer.getPixelRatio() * 100) / 100, ...this.state(), frames: this.frames, ms: tenth(this.span / n), work: tenth(this.work / n), bins: this.bins, calls: Math.round(this.calls / n), triangles: Math.round(this.triangles / n), textures: memory.textures, shapes: memory.geometries, late: this.late }
  }
  /** Sends what was counted and starts over; a lost report is not worth asking twice. */
  send() {
    if (this.frames > 120) void ask({ t: 'perf', load: this.load() }, 6000).catch(() => null)
    this.bins = BINS.map(() => 0); this.frames = this.span = this.work = this.calls = this.triangles = 0; this.late = []
  }
}
