import type { Feel } from '../../shared/kart'
import type { Look } from './look'

/** ?tune: sliders for every number while driving. */
export const tune = (feel: Feel, look: Look) => {
  const box = document.createElement('div'); box.id = 'tune'
  for (const [o, name] of [[feel, '달리기'], [look, '화면']] as const) {
    box.append(Object.assign(document.createElement('b'), { textContent: name }))
    for (const [k, v] of Object.entries(o)) {
      if (typeof v !== 'number') continue
      const l = document.createElement('label'), r = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: String(v * 2.5 || 1), step: String(Math.max(0.01, v / 50)), value: String(v) }), out = document.createElement('span')
      out.textContent = String(v); r.oninput = () => { (o as Record<string, unknown>)[k] = +r.value; out.textContent = r.value }
      l.append(k, r, out); box.append(l)
    }
  }
  document.body.append(box)
}
