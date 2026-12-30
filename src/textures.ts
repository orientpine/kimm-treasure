import * as THREE from 'three'
import { quality } from './quality'

/** Between two swaps, so that a phone never uploads several large pictures in one frame. */
const PAUSE_MS = 250
const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
const picture = async (url: string) => {
  const img = new Image()
  img.src = url
  await img.decode()
  // the sky alone would take 40 MB of a phone's memory
  if (!quality.phone || img.width <= 2048) return img
  const c = document.createElement('canvas')
  c.width = 2048; c.height = Math.round((img.height * 2048) / img.width)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c
}

/** Every texture starts as a small stand-in and turns into the full picture later, so the campus opens after a fraction of the download. */
export class Pictures {
  private uses = new Map<string, THREE.Texture[]>()
  private arriving: Promise<unknown>[] = []

  constructor(private loader: THREE.TextureLoader) {}

  get(name: string) {
    let t!: THREE.Texture
    this.arriving.push(new Promise((done, fail) => { t = this.loader.load(`tex/small/${name}.webp`, done, undefined, fail) }))
    this.uses.set(name, [...(this.uses.get(name) ?? []), t])
    return t
  }

  /** Resolves once every stand-in asked for so far is there. */
  ready() { return Promise.all(this.arriving) }

  /** What the eye meets first comes first; surface relief comes last. A picture that fails is tried again later and until then the stand-in stays. A swap can stall a phone for a moment, so it waits until calm() says nobody is being timed. */
  async sharpen(first: string[], calm: () => boolean) {
    const rank = (n: string) => (first.includes(n) ? first.indexOf(n) : n.endsWith('_n') ? 99 : 50)
    let left = [...this.uses.keys()].sort((a, b) => rank(a) - rank(b))
    for (let wait = 5000; left.length; wait *= 2) {
      const failed: string[] = []
      for (const name of left) {
        const img = await picture(`tex/${name}.webp`).catch(() => null)
        if (!img) { failed.push(name); continue }
        while (!calm()) await pause(500)
        for (const t of this.uses.get(name)!) {
          t.dispose() // its storage on the graphics card has the small size
          t.image = img
          t.needsUpdate = true
        }
        await pause(PAUSE_MS)
      }
      left = failed
      if (left.length) await pause(wait)
    }
  }
}
