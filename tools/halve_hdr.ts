import { FloatType } from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'

/** Halves a Radiance sky: bun tools/halve_hdr.ts in.hdr out.hdr. Light and window reflections were compared at full and half size and look the same. */
const [from, to] = process.argv.slice(2), loader = new HDRLoader().setDataType(FloatType)
const src = loader.parse(await Bun.file(from).arrayBuffer()) as { width: number; height: number; data: Float32Array }
const w = src.width / 2, h = src.height / 2, out: number[] = [...new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`)]
for (let y = 0; y < h; y++) {
  const planes: number[][] = [[], [], [], []]
  for (let x = 0; x < w; x++) {
    const c = [0, 1, 2].map(k => [0, 1].flatMap(j => [0, 1].map(i => src.data[((y * 2 + j) * src.width + x * 2 + i) * 4 + k])).reduce((a, b) => a + b) / 4)
    const top = Math.max(...c), e = top < 1e-32 ? 0 : Math.floor(Math.log2(top)) + 1, scale = 256 / 2 ** e
    c.forEach((v, k) => planes[k].push(e || top ? Math.min(255, Math.floor(v * scale)) : 0))
    planes[3].push(top < 1e-32 ? 0 : e + 128)
  }
  out.push(2, 2, w >> 8, w & 255)
  for (const p of planes) for (let i = 0; i < w; i += 128) { const run = p.slice(i, i + 128); out.push(run.length, ...run) }
}
await Bun.write(to, new Uint8Array(out))
