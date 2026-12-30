import { expect, test } from 'bun:test'
import { packSky, unpackSky } from '../src/sky'

test('a packed sky comes out again exactly as it went in, whatever is in it', () => {
  let seed = 5
  const w = 37, h = 11, any = Uint8Array.from({ length: w * h * 4 }, () => (seed = (seed * 16807) % 2147483647) & 255), smooth = Uint8Array.from({ length: w * h * 4 }, (_, i) => 120 + (i >> 5))
  for (const rgbe of [any, smooth, new Uint8Array(w * h * 4), new Uint8Array(w * h * 4).fill(255)]) expect(unpackSky(packSky(rgbe, w, h).buffer)).toEqual({ w, h, rgbe })
})
