import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { heightAt } from '../shared/campus'
import { onCourse } from '../shared/course-clear'
import { buildCampus } from './buildings'
import { grassMask, paint, terrain, type Textures } from './ground'
import { props } from './props'
import { Governor, quality, settings } from './quality'
import { Pictures } from './textures'
import { forest, lawn } from './trees'

export const SUN = new THREE.Vector3(-0.52, 0.72, 0.46).normalize()
const SKY_TURN = 0.6013 - Math.atan2(SUN.z, SUN.x)
export type Hooks<T> = {
  /** 0 to 1 while the first pictures arrive. */
  progress: (part: number) => void
  /** Shows the player why the game cannot start and offers another try. */
  failed: (why: string) => void
  /** Whatever else the page needs before it opens, loaded in the first round. */
  extra: (manager: THREE.LoadingManager) => Promise<T>
}

/** The campus on a canvas: light, sky, ground, buildings and trees. Both games start from here. */
export const openWorld = async <T>(canvas: HTMLCanvasElement, hooks: Hooks<T>) => {
  const renderer = (() => {
    try { return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }) }
    catch (e) { hooks.failed('이 브라우저에서는 3D 화면을 그릴 수 없어요. 크롬이나 사파리로 열어 주세요.'); throw e }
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
  sun.shadow.normalBias = 0.06
  scene.add(sun, sun.target)

  const manager = new THREE.LoadingManager(), governor = new Governor(renderer), loader = new THREE.TextureLoader(manager)
  const pictures = new Pictures(loader), cache = new Map<string, THREE.Texture>()
  const tex: Textures = (name, metres, color = true) => {
    const key = `${name}@${metres}`
    let t = cache.get(key)
    if (!t) {
      t = pictures.get(name)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.setScalar(1 / metres)
      t.anisotropy = quality.tier === 'low' ? 2 : 8
      if (color) t.colorSpace = THREE.SRGBColorSpace
      cache.set(key, t)
    }
    return t
  }

  /** Downloads come in two rounds, and the second is only known once the first has arrived. */
  let round = 0
  manager.onProgress = (_, n, all) => hooks.progress((round + n / all) / 2)
  const failed = (e: unknown): never => { hooks.failed('게임을 다 받지 못했어요. 신호를 확인하고 다시 받아 주세요.'); throw e }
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

  const trees = forest(tex, foliage), grass = lawn((mow => (x: number, z: number) => (onCourse.at(x, z) ? 0 : mow(x, z)))(grassMask(mask.image))), things = props(tex)
  scene.add(terrain(tex, mask), paint(), buildCampus(tex, hdr, SKY_TURN), trees.group, grass.mesh, things.group)

  /** Moves the shadow and the nearby greenery along with whoever is being watched; yaw is where the camera looks. */
  const attend = (x: number, z: number, yaw: number) => {
    trees.update(x, z)
    grass.update(cam.position.x - Math.sin(yaw) * 6, cam.position.z - Math.cos(yaw) * 6)
    const texel = (settings.reach * 2) / settings.shadow, ahead = settings.reach * 0.35
    const sx = Math.round((x - Math.sin(yaw) * ahead) / texel) * texel, sz = Math.round((z - Math.cos(yaw) * ahead) / texel) * texel
    sun.target.position.set(sx, heightAt(sx, sz), sz)
    sun.position.copy(SUN).multiplyScalar(200).add(sun.target.position)
  }
  /** Shaders are built before the page opens; a lost graphics context must not leave the player waiting for it. */
  const ready = async () => {
    sun.position.copy(SUN)
    await Promise.race([renderer.compileAsync(scene, cam), new Promise(r => setTimeout(r, 4000))])
    await pictures.ready().catch(failed)
  }
  return { renderer, scene, cam, governor, tex, piers: things.piers, extra, attend, ready, sharpen: (calm: () => boolean) => pictures.sharpen(['asphalt_c', 'tile_c', 'foliage', 'grass_c', 'sky'], calm) }
}
