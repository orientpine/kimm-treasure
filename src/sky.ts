import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

/** The neighbour a value most likely resembles: left, above, or the one between them. */
const guess = (left: number, up: number, corner: number) => { const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner); return a <= b && a <= c ? left : b <= c ? up : corner }
/** Walks the four planes (red less green, green, blue less green, brightness) and lets each value be exchanged for its difference from the guess, or back. */
const walk = (w: number, h: number, at: (i: number) => number, visit: (i: number, guessed: number) => void) => { for (let p = 0; p < 4; p++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (p * h + y) * w + x; visit(i, guess(x ? at(i - 1) : 0, y ? at(i - w) : 0, x && y ? at(i - w - 1) : 0)) } }

/** The same light in two fifths less of a download: differences from the neighbours pack far better than the values themselves. */
export const packSky = (rgbe: Uint8Array, w: number, h: number) => {
  const planes = new Uint8Array(w * h * 4), out = new Uint8Array(4 + planes.length)
  for (let i = 0; i < w * h; i++) { const [r, g, b, e] = rgbe.subarray(i * 4); planes[i] = r - g; planes[i + w * h] = g; planes[i + w * h * 2] = b - g; planes[i + w * h * 3] = e }
  new DataView(out.buffer).setUint16(0, w); new DataView(out.buffer).setUint16(2, h)
  walk(w, h, i => planes[i], (i, guessed) => { out[4 + i] = planes[i] - guessed })
  return out
}
export const unpackSky = (file: ArrayBuffer) => {
  const v = new DataView(file), w = v.getUint16(0), h = v.getUint16(2), planes = new Uint8Array(file, 4).slice(), n = w * h, rgbe = new Uint8Array(n * 4)
  // written out, not through walk: half a million values while the page opens
  for (let i = 0, p = 0; p < 4; p++) for (let y = 0; y < h; y++) for (let x = 0, left = 0, corner = 0; x < w; x++, i++) { const up = y ? planes[i - w] : 0; planes[i] += guess(left, up, corner); left = planes[i]; corner = up }
  for (let i = 0; i < n; i++) { const g = planes[i + n]; rgbe[i * 4] = planes[i] + g; rgbe[i * 4 + 1] = g; rgbe[i * 4 + 2] = planes[i + n * 2] + g; rgbe[i * 4 + 3] = planes[i + n * 3] }
  return { w, h, rgbe }
}

/** Reads what tools/pack_sky.ts wrote, by handing three.js the picture as it was before. */
export class SkyLoader extends HDRLoader {
  parse(buffer: ArrayBuffer) {
    const { w, h, rgbe } = unpackSky(buffer), head = new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`), whole = new Uint8Array(head.length + rgbe.length)
    whole.set(head); whole.set(rgbe, head.length)
    return super.parse(whole.buffer)
  }
}
