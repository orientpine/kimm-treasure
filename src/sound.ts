let ctx: AudioContext | null = null
let on = localStorage.getItem('kimm-treasure-sound') !== 'off'

export const soundOn = () => on
export const toggleSound = () => { on = !on; localStorage.setItem('kimm-treasure-sound', on ? 'on' : 'off'); return on }
/** Browsers only allow audio after a tap, so this is called from the start button. */
export const wake = () => { ctx ??= new AudioContext(); void ctx.resume() }

const tone = (f: number, at: number, len: number, vol: number, type: OscillatorType = 'triangle') => {
  if (!ctx || !on) return
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at
  o.type = type; o.frequency.value = f
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.02)
}
export const sounds = {
  pick: (kind: number) => [0, 4, 7, 12].slice(0, 2 + Math.min(2, kind)).forEach((s, i) => tone(660 * 2 ** (s / 12), i * 0.07, 0.35, 0.14)),
  stop: () => { tone(784, 0, 0.25, 0.14); tone(1175, 0.1, 0.4, 0.14) },
  count: (go: boolean) => tone(go ? 1046 : 523, 0, go ? 0.5 : 0.16, 0.12, 'square'),
  finish: () => [0, 4, 7, 12, 16].forEach((s, i) => tone(523 * 2 ** (s / 12), i * 0.11, 0.6, 0.12)),
  step: () => tone(95 + Math.random() * 30, 0, 0.06, 0.05, 'sine'),
  sense: (v: number) => tone(420 + v * 130, 0, 0.09, 0.05, 'sine'),
}
