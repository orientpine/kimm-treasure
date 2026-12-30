import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { campus, heightAt } from '../shared/campus'
import { buildCampus } from './buildings'
import { grassMask, paint, terrain, type Textures } from './ground'
import { props } from './props'
import { Governor, quality, settings } from './quality'
import { Pictures } from './textures'
import { cut } from './tiles'
import { forest, lawn } from './trees'

export const SUN = new THREE.Vector3(-0.52, 0.72, 0.46).normalize()
const SKY_TURN = 0.6013 - Math.atan2(SUN.z, SUN.x)
export type Hooks<T> = {
  /** 0 to 1 while the first pictures arrive. */
  progress: (part: number) => void
  /** Shows the player why the game cannot start and offers another try. */
  /** drawable: another try may help; otherwise only another browser can. */
  failed: (why: string, drawable: boolean) => void
  /** For a page where everything that moves brings its own dark patch and which can leave out every second picture: shadows are then taken once on a phone, and the pace aims for an even 60 or 30. */
  even?: boolean
  /** Whatever else the page needs before it opens, loaded in the first round. */
  extra: (manager: THREE.LoadingManager) => Promise<T>
}

/** The campus on a canvas: light, sky, ground, buildings and trees. Both games start from here. */
export const openWorld = async <T>(canvas: HTMLCanvasElement, hooks: Hooks<T>) => {
  // shadows that follow the player need the real trees around him to throw them, and a map of the old size to stay quick
  if (!hooks.even) Object.assign(settings, { still: false }, { low: { shadow: 1024, nearTrees: 35 }, mid: { ratio: 1.6, shadow: 1536, nearTrees: 50 }, high: { nearTrees: 90 } }[quality.tier])
  const renderer = (() => {
    try { return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }) }
    catch (e) { hooks.failed('이 브라우저에서는 3D 화면을 그릴 수 없어요. 크롬이나 사파리로 열어 주세요.', false); throw e }
  })()
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.78
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.12, 2600)
  scene.fog = new THREE.Fog(0xb9cde0, 160, 1500)
  const sun = new THREE.DirectionalLight(0xffedd0, 4.6)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(settings.shadow)
  const sc = sun.shadow.camera
  sc.left = sc.bottom = -settings.reach; sc.right = sc.top = settings.reach; sc.near = 1; sc.far = 420
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = settings.still ? 0.2 : 0.06
  scene.add(sun, sun.target)

  const manager = new THREE.LoadingManager(), governor = new Governor(renderer, hooks.even), loader = new THREE.TextureLoader(manager)
  const pictures = new Pictures(loader, quality.phone), cache = new Map<string, THREE.Texture>()
  const tex: Textures = (name, metres, color = true) => {
    const key = `${name}@${metres}`
    let t = cache.get(key)
    if (!t) {
      t = pictures.get(name)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.setScalar(1 / metres)
      t.anisotropy = { low: 2, mid: 4, high: 8 }[quality.tier]
      if (color) t.colorSpace = THREE.SRGBColorSpace
      cache.set(key, t)
    }
    return t
  }

  /** Downloads come in two rounds, and the second is only known once the first has arrived. */
  let round = 0
  manager.onProgress = (_, n, all) => hooks.progress((round + n / all) / 2)
  const failed = (e: unknown): never => { hooks.failed('게임을 다 받지 못했어요. 신호를 확인하고 다시 받아 주세요.', true); throw e }
  const foliage = pictures.get('foliage'), sky = pictures.get('sky')
  const [mask, hdr, extra] = await Promise.all([loader.loadAsync('tex/ground.webp'), new HDRLoader(manager).loadAsync('tex/sky.hdr'), hooks.extra(manager)]).catch(failed)
  round = 1
  sky.mapping = hdr.mapping = THREE.EquirectangularReflectionMapping
  sky.colorSpace = THREE.SRGBColorSpace
  scene.background = sky
  scene.backgroundIntensity = 1.25
  scene.environment = hdr
  scene.environmentIntensity = 0.42
  scene.add(new THREE.HemisphereLight(0xcfdcec, 0x857d63, 1.25))
  scene.backgroundRotation.y = scene.environmentRotation.y = SKY_TURN

  const trees = forest(tex, foliage), grass = lawn(grassMask(mask.image)), things = props(tex)
  const fixed = new THREE.Group()
  fixed.add(terrain(tex, mask), paint(), buildCampus(tex, hdr, SKY_TURN), things.group)
  const tiles = cut(fixed)
  scene.add(fixed, trees.group, grass.mesh)

  /** Moves the shadow and the nearby greenery along with whoever is being watched; yaw is where the camera looks. True when that took more than a glance. */
  let seenX = Infinity, seenZ = Infinity
  const attend = (x: number, z: number, yaw: number) => {
    const moved = Math.hypot(x - seenX, z - seenZ) > 8
    if (moved) { seenX = x; seenZ = z; for (const t of tiles) t.mesh.visible = Math.hypot(t.x - x, t.z - z) - t.r < t.far }
    trees.update(x, z)
    grass.update(cam.position.x - Math.sin(yaw) * 6, cam.position.z - Math.cos(yaw) * 6)
    if (settings.still) return moved
    const texel = (settings.reach * 2) / settings.shadow, ahead = settings.reach * 0.35
    const sx = Math.round((x - Math.sin(yaw) * ahead) / texel) * texel, sz = Math.round((z - Math.cos(yaw) * ahead) / texel) * texel
    sun.target.position.set(sx, heightAt(sx, sz), sz)
    sun.position.copy(SUN).multiplyScalar(200).add(sun.target.position)
    return moved
  }
  /** Shaders are built before the page opens; a lost graphics context must not leave the player waiting for it. */
  const ready = async () => {
    sun.position.copy(SUN)
    if (settings.still) frame()
    await Promise.race([renderer.compileAsync(scene, cam), new Promise(r => setTimeout(r, 4000))])
    await pictures.ready().catch(failed)
    once()
    // a phone may throw away everything on the graphics card while the page is in the background; three.js brings back what it was given, but not what was drawn there
    canvas.addEventListener('webglcontextrestored', once)
  }
  /** The pictures that are taken once and then used all the time. */
  const once = () => {
    trees.picture(renderer)
    // everything is drawn once into a single pixel, so that nothing has to travel to the graphics card in the middle of a race
    const hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = [], all = settings.still ? trees.casters() : null
    if (all) scene.add(all)
    scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true } if (o.frustumCulled) { culled.push(o); o.frustumCulled = false } })
    if (settings.still) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true }
    renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1)
    renderer.render(scene, cam)
    renderer.setScissorTest(false)
    for (const o of hidden) o.visible = false
    for (const o of culled) o.frustumCulled = true
    if (all) { scene.remove(all); all.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose() }) }
  }
  /** Points the one shadow picture at the whole campus, as tightly as its outline allows. */
  const frame = () => {
    const xs = campus.bound.map(p => p[0]), zs = campus.bound.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
    sun.target.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2)
    sun.position.copy(SUN).multiplyScalar(700).add(sun.target.position)
    sc.position.copy(sun.position); sc.lookAt(sun.target.position); sc.updateMatrixWorld()
    const inv = sc.matrixWorld.clone().invert(), v = new THREE.Vector3(), box = new THREE.Box3()
    for (const [x, z] of campus.bound) for (const h of [-5, 45]) box.expandByPoint(v.set(x, h, z).applyMatrix4(inv))
    sc.left = box.min.x; sc.right = box.max.x; sc.bottom = box.min.y; sc.top = box.max.y; sc.near = 1; sc.far = 1500
    sc.updateProjectionMatrix()
  }
  return { renderer, scene, cam, governor, tex, piers: things.piers, extra, attend, ready, sharpen: (calm: () => boolean) => pictures.sharpen(['asphalt_c', 'tile_c', 'foliage', 'grass_c', 'sky'], calm, renderer) }
}
