import { afterAll, expect, test } from 'bun:test'
import * as THREE from 'three'

const names = ['matchMedia', 'location', 'localStorage', 'sessionStorage', 'fetch', 'Image'] as const, was = names.map(n => Object.getOwnPropertyDescriptor(globalThis, n))
const log: string[] = []
let racing = false
class Picture { src = ''; width = 8; height = 8; async decode() { log.push(racing ? 'unpacked in a race' : 'unpacked') } }
Object.assign(globalThis, { matchMedia: () => ({ matches: true }), location: { hostname: '', origin: '', search: '' }, localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null }, Image: Picture })
const { Pictures } = await import('../src/textures')
afterAll(() => names.forEach((n, i) => (was[i] ? Object.defineProperty(globalThis, n, was[i]) : Reflect.deleteProperty(globalThis, n))))

test('a picture used at two scales is one picture, and nothing of it is unpacked or sent while somebody races', async () => {
  let loads = 0
  const loader = { load: (_: string, done: (t: THREE.Texture) => void) => { loads++; const t = new THREE.Texture({ small: true } as never); queueMicrotask(() => done(t)); return t } }
  const pictures = new Pictures(loader as never), wide = pictures.get('tile_c'), tight = pictures.get('tile_c'), unseen = pictures.get('sky')
  tight.repeat.set(3, 3)
  expect([loads, tight.source === wide.source, wide.repeat.x]).toEqual([2, true, 1])
  // a race begins while the first file is on its way and ends a little later
  globalThis.fetch = (async () => { racing = true; setTimeout(() => { racing = false }, 20); return new Response(new Blob(['x'])) }) as never
  const renderer = { properties: { has: (t: THREE.Texture) => t !== unseen }, initTexture: (t: THREE.Texture) => { log.push(racing ? 'sent in a race' : t === unseen ? 'sent unseen' : (t.image as { small?: boolean }).small ? 'sent small' : 'sent') } }
  await pictures.sharpen(['tile_c'], () => !racing, renderer as never)
  expect(log).toEqual(['unpacked', 'sent', 'sent', 'unpacked'])
})
