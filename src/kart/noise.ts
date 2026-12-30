import { soundOn } from '../sound'

/** Everything heard while driving is made here from plain waves; there are no recordings. */
export class Motor {
  private ctx = new AudioContext()
  private out = this.ctx.createGain()
  private hum: OscillatorNode[]; private humGain = this.ctx.createGain(); private lid = this.ctx.createBiquadFilter()
  private skid = this.ctx.createGain(); private wind = this.ctx.createGain(); private roar = this.ctx.createGain()
  private hiss: AudioBuffer
  constructor() {
    // the race plays along with whatever somebody listens to
    const session = (navigator as { audioSession?: { type: string } }).audioSession; if (session) session.type = 'ambient'
    const c = this.ctx
    this.out.connect(c.destination)
    this.hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.lid.type = 'lowpass'; this.lid.frequency.value = 500; this.humGain.gain.value = 0
    this.hum = (['sawtooth', 'square', 'sawtooth'] as OscillatorType[]).map((type, i) => { const o = c.createOscillator(); o.type = type; o.detune.value = [0, -1200, 9][i]; o.connect(this.lid); o.start(); return o })
    this.lid.connect(this.humGain).connect(this.out)
    for (const [g, type, f, q] of [[this.skid, 'bandpass', 1500, 2.2], [this.wind, 'lowpass', 900, 0.4], [this.roar, 'bandpass', 420, 0.8]] as const) {
      const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = this.hiss; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0
      s.connect(b).connect(g).connect(this.out); s.start()
    }
  }
  /** For recordings: the same sound as a stream. */
  tap() { const d = this.ctx.createMediaStreamDestination(); this.out.connect(d); return d.stream }
  /** Must be called from a tap, or a phone stays silent. */
  wake() { if (this.ctx.state !== 'running') void this.ctx.resume() }
  /** While nobody is looking: the engine would hum on, and drink from the battery. */
  sleep() { void this.ctx.suspend() }
  /** pace: 0 to 1 of normal top speed, more while boosting. */
  run(pace: number, drifting: boolean, boosting: boolean, flying: boolean) {
    const t = this.ctx.currentTime, on = soundOn() ? 1 : 0, set = (p: AudioParam, v: number, k = 0.06) => p.setTargetAtTime(v, t, k)
    for (const o of this.hum) set(o.frequency, 52 + pace * 108 + (flying ? 34 : 0) + (boosting ? 26 : 0))
    set(this.lid.frequency, 380 + pace * 900 + (boosting ? 900 : 0)); set(this.humGain.gain, on * (0.055 + pace * 0.03))
    set(this.skid.gain, on * (drifting && !flying ? 0.1 : 0), 0.04); set(this.wind.gain, on * pace * pace * 0.05); set(this.roar.gain, on * (boosting ? 0.3 : 0), 0.05)
  }
  /** A light beat made of three waves; quicker on the way to the finish. bar counts eighth notes. */
  private beat = 0; private next = 0
  play(hurry: boolean) {
    const t = this.ctx.currentTime, eighth = hurry ? 0.19 : 0.22
    if (!soundOn()) return
    if (this.next < t - 0.5) this.next = t + 0.05
    while (this.next < t + 0.15) {
      const b = this.beat++ % 32, at = this.next - t, root = [98, 98, 116.5, 87.3][b >> 3], tune = [0, 3, 7, 10, 7, 3, 5, 7, 0, 3, 7, 12, 10, 7, 5, 3][b % 16]
      if (b % 2 === 0) this.blip(root, root, eighth * 0.9, 0.055, 'triangle', at)
      if (b % 4 === 0) this.blip(120, 45, 0.1, 0.1, 'sine', at)
      if (b % 4 === 2) this.blip(2400, 1200, 0.03, 0.012, 'square', at)
      if (b % 8 !== 7) this.blip(root * 4 * 2 ** (tune / 12), root * 4 * 2 ** (tune / 12), eighth * 0.7, 0.016, 'square', at)
      this.next += eighth
    }
  }
  quiet() { for (const g of [this.humGain, this.skid, this.wind, this.roar]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1) }
  private blip(f0: number, f1: number, len: number, vol: number, type: OscillatorType, at = 0) {
    if (!soundOn()) return
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + at
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(this.out); o.start(t); o.stop(t + len)
  }
  count(go: boolean) { this.blip(go ? 990 : 495, go ? 990 : 495, go ? 0.55 : 0.18, 0.12, 'square') }
  charge(l: number) { this.blip(520 + l * 180, 780 + l * 260, 0.12, 0.09, 'square') }
  /** The gauge has turned into a booster. */
  ready() { [740, 988, 1480].forEach((f, i) => this.blip(f, f * 1.01, 0.13, 0.09, 'triangle', i * 0.06)) }
  /** The short burst after a drift. */
  puff() { this.blip(240, 860, 0.2, 0.12, 'sawtooth'); this.blip(1500, 600, 0.1, 0.05, 'square') }
  launch(l: number) { this.blip(180, 900 + l * 300, 0.35, 0.14, 'sawtooth') }
  hop() { this.blip(210, 330, 0.09, 0.08, 'triangle') }
  bump(v: number) { this.blip(130, 45, 0.18, Math.min(0.4, 0.08 + v * 0.02), 'triangle') }
  land(v: number) { this.blip(95, 40, 0.16, Math.min(0.35, v * 0.03), 'sine') }
  lap() { [660, 880, 1175].forEach((f, i) => this.blip(f, f, 0.16, 0.1, 'triangle', i * 0.08)) }
  win() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.blip(f, f, 0.24, 0.12, 'triangle', i * 0.12)) }
}
