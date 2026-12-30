import * as THREE from 'three'

/** Between two swaps, so that a phone never uploads several large pictures in one frame. */
const PAUSE_MS = 250
const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
const fetched = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.blob() }
const picture = async (file: Blob, phone: boolean) => {
  const img = new Image(), url = URL.createObjectURL(file)
  img.src = url
  await img.decode().finally(() => URL.revokeObjectURL(url))
  // the sky alone would take 40 MB of a phone's memory
  if (!phone || img.width <= 2048) return img
  const c = document.createElement('canvas')
  c.width = 2048; c.height = Math.round((img.height * 2048) / img.width)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c
}

/** Every texture starts as a small stand-in and turns into the full picture later, so the campus opens after a fraction of the download. */
export class Pictures {
  private uses = new Map<string, THREE.Texture[]>()
  private arriving: Promise<unknown>[] = []

  constructor(private loader: THREE.TextureLoader, private phone: boolean) {}

  /** Asked for again, for another scale, it is the same picture under a second name: the graphics card keeps one copy. */
  get(name: string) {
    const uses = this.uses.get(name)
    if (uses) { const t = uses[0].clone(); uses.push(t); return t }
    let t!: THREE.Texture
    this.arriving.push(new Promise((done, fail) => { t = this.loader.load(`tex/small/${name}.webp`, done, undefined, fail) }))
    this.uses.set(name, [t])
    return t
  }

  /** Resolves once every stand-in asked for so far is there. */
  ready() { return Promise.all(this.arriving) }

  /** What the eye meets first comes first; surface relief comes last. A picture that fails is tried again later and until then the stand-in stays. A swap can stall a phone for a moment, so it waits until calm() says nobody is being timed. */
  async sharpen(first: string[], calm: () => boolean, renderer: THREE.WebGLRenderer) {
    const rank = (n: string) => (first.includes(n) ? first.indexOf(n) : n.endsWith('_n') ? 99 : 50)
    const quiet = async () => { while (!calm()) await pause(500) }
    let left = [...this.uses.keys()].sort((a, b) => rank(a) - rank(b))
    for (let wait = 5000; left.length; wait *= 2) {
      const failed: string[] = []
      for (const name of left) {
        const file = await fetched(`tex/${name}.webp`).catch(() => null)
        // unpacking a picture stalls a phone as well as sending it
        await quiet()
        const img = file && (await picture(file, this.phone).catch(() => null))
        if (!img) { failed.push(name); continue }
        await quiet()
        const uses = this.uses.get(name)!, shown = uses.filter(t => renderer.properties.has(t))
        for (const t of uses) t.dispose() // its storage on the graphics card has the small size
        for (const t of uses) { t.image = img; t.needsUpdate = true }
        // sent now, or it would travel in the middle of a race, when the first thing that wears it comes into view
        for (const t of shown) renderer.initTexture(t)
        await pause(PAUSE_MS)
      }
      left = failed
      if (left.length) await pause(wait)
    }
  }
}
