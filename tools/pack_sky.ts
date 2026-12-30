import { FloatType } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { packSky, SkyLoader } from '../src/sky'

/** Packs a Radiance sky smaller without changing a single value: bun tools/pack_sky.ts public/tex/sky.hdr public/tex/sky.light. Stops when what comes out again is not the same light. */
const [from, to] = process.argv.slice(2), file = await Bun.file(from).bytes(), head = new TextDecoder().decode(file.subarray(0, 200)), size = /-Y (\d+) \+X (\d+)\n/.exec(head)
if (!size) throw new Error('no size in the header')
const h = Number(size[1]), w = Number(size[2]), rgbe = new Uint8Array(w * h * 4)
let at = head.indexOf(size[0]) + size[0].length
for (let y = 0; y < h; y++) { at += 4; for (let p = 0; p < 4; p++) for (let x = 0; x < w;) { const n = file[at++]; if (n > 128) { for (let i = 0; i < n - 128; i++) rgbe[(y * w + x++) * 4 + p] = file[at]; at++ } else for (let i = 0; i < n; i++) rgbe[(y * w + x++) * 4 + p] = file[at++] } }
const packed = packSky(rgbe, w, h)
for (const type of [undefined, FloatType]) {
  const [a, b] = [[HDRLoader, file], [SkyLoader, packed]].map(([L, f]) => { const l = new (L as typeof HDRLoader)(); if (type) l.setDataType(type); return l.parse((f as Uint8Array).slice().buffer) as { data: Float32Array } })
  if (!Buffer.from(a.data.buffer).equals(Buffer.from(b.data.buffer))) throw new Error('not the same light')
}
await Bun.write(to, packed)
console.log(`${w}x${h}, the same light: ${Bun.gzipSync(file).length} -> ${Bun.gzipSync(packed).length} bytes on the way`)
