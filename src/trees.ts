import * as THREE from 'three'
import { campus, heightAt } from '../shared/campus'
import type { Textures } from './ground'
import { Mesher, rng, type V3 } from './mesher'
import { settings } from './quality'

/** kind 0 red pine, 1 zelkova, 2 metasequoia */
const SHAPES = [
  { h: 10.5, crown: 6.6, rx: 3.0, ry: 2.6, tiles: [3], cards: 78, size: 2.3, bark: [1.25, 0.78, 0.58] },
  { h: 9.5, crown: 6.1, rx: 3.5, ry: 3.3, tiles: [0, 1], cards: 92, size: 2.3, bark: [0.85, 0.8, 0.74] },
  { h: 14.6, crown: 8.7, rx: 2.9, ry: 6.1, tiles: [2], cards: 104, size: 1.75, bark: [1.0, 0.72, 0.58] },
] as const

const trunk = (k: number, near: boolean) => {
  const s = SHAPES[k], m = new Mesher(), r = rng(9 + k), col = s.bark as unknown as [number, number, number]
  const limb = (a: V3, b: V3, ra: number, rb: number, sides: number) => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length()
    d.normalize()
    const u = new THREE.Vector3(0, 0, 1).cross(d).normalize(), v = d.clone().cross(u)
    if (!Number.isFinite(u.x) || u.lengthSq() < 0.5) { u.set(1, 0, 0); v.set(0, 0, 1) }
    const at = (p: V3, rad: number, i: number): V3 => { const t = (i / sides) * Math.PI * 2; return [p[0] + (u.x * Math.cos(t) + v.x * Math.sin(t)) * rad, p[1] + (u.y * Math.cos(t) + v.y * Math.sin(t)) * rad, p[2] + (u.z * Math.cos(t) + v.z * Math.sin(t)) * rad] }
    for (let i = 0; i < sides; i++) {
      const t = ((i + 0.5) / sides) * Math.PI * 2, n: V3 = [u.x * Math.cos(t) + v.x * Math.sin(t), u.y * Math.cos(t) + v.y * Math.sin(t), u.z * Math.cos(t) + v.z * Math.sin(t)]
      m.quad([at(a, ra, i), at(a, ra, i + 1), at(b, rb, i + 1), at(b, rb, i)], n, [[(i / sides) * 1.2, 0], [((i + 1) / sides) * 1.2, 0], [((i + 1) / sides) * 1.2, L], [(i / sides) * 1.2, L]], col)
    }
  }
  const sides = near ? 9 : 5, bend: V3 = k === 0 ? [0.5, s.h * 0.55, 0.25] : [0.05, s.h * 0.5, 0]
  limb([0, -0.6, 0], bend, k === 1 ? 0.27 : 0.22, 0.15, sides)
  limb(bend, [bend[0] * 0.4, s.h * 0.9, 0], 0.15, 0.04, sides)
  if (near) for (let i = 0; i < 9; i++) {
    const t = (i / 9) * Math.PI * 2 + r(), y = s.h * (0.36 + 0.4 * (i / 9)), len = s.rx * (0.55 + 0.3 * r())
    limb([bend[0] * 0.7, y, bend[2] * 0.7], [Math.cos(t) * len, y + len * (k === 2 ? 0.25 : 0.6), Math.sin(t) * len], 0.07, 0.02, 5)
  }
  return m.geometry()
}

const crown = (k: number, near: boolean) => {
  const s = SHAPES[k], r = rng(77 + k * 5), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []
  const n = near ? s.cards : 13, size = near ? s.size : s.size * 2.05
  const q = new THREE.Quaternion(), e = new THREE.Euler(), a = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    const v = 1 - (2 * (i + 0.5)) / n, t = i * 2.39996 + r() * 0.5, flat = Math.sqrt(1 - v * v), depth = near ? 0.55 + 0.45 * Math.sqrt(r()) : 0.62
    const cone = k === 2 ? 1.25 * ((1.04 - v) / 2) ** 0.8 / Math.max(0.35, flat) : k === 0 ? 0.75 + 0.35 * Math.cos(v * 3) : 1
    const x = Math.cos(t) * flat * s.rx * cone * depth, y = s.crown + v * s.ry * (k === 2 ? 1 : depth), z = Math.sin(t) * flat * s.rx * cone * depth
    e.set((r() - 0.5) * 1.3, r() * Math.PI * 2, (r() - 0.5) * 0.9)
    q.setFromEuler(e)
    const tile = s.tiles[Math.floor(r() * s.tiles.length)], w = size * (0.8 + 0.4 * r()) * (k === 2 ? 0.55 + 0.55 * ((1 - v) / 2) : 1), o = pos.length / 3
    const light = 0.55 + 0.45 * ((v + 1) / 2) * depth + 0.12 * r()
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      a.set((cx * w) / 2, (cy * w) / 2, 0).applyQuaternion(q)
      pos.push(x + a.x, y + a.y, z + a.z)
      const N = new THREE.Vector3((x + a.x) / s.rx, ((y + a.y - s.crown) / s.ry) * 0.9 + 0.35, (z + a.z) / s.rx).normalize()
      nor.push(N.x, N.y, N.z)
      uv.push(((tile % 2) + (cx + 1) / 2) / 2, 1 - (Math.floor(tile / 2) + (1 - cy) / 2) / 2)
      col.push(light, light, light)
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx)
  return g
}

export const time = { value: 0 }
/** Fewer and fewer dots the closer it is to the lens, none within half of the clearance. */
const THIN = 'float far = length(vViewPosition); if (far < uClear && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > smoothstep(uClear * .5, uClear, far)) discard;'
/** Metres from the lens inside which crowns dissolve, so a tree behind the runner never blocks the view. */
export const clearance = { value: 0 }

/** Leaves are lit by the crown's round normal on both faces, so cards never flash dark when seen from behind. */
export const leafy = (mat: THREE.MeshLambertMaterial, sway: string, dissolve = false) => {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uT = time
    sh.uniforms.uClear = clearance
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 iw = vec3(instanceMatrix[3].x, 0., instanceMatrix[3].z);
      #else
        vec3 iw = vec3(0.);
      #endif
      ${sway}`)
    if (dissolve) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uClear;').replace('#include <map_fragment>', `#include <map_fragment>\n${THIN}`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <alphatest_fragment>', `diffuseColor.a *= 1. + clamp(.35 * log2(max(length(dFdx(vMapUv * 2048.)), length(dFdy(vMapUv * 2048.)))), 0., 1.4);\n#include <alphatest_fragment>`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(.15, .18, .07);')
  }
  return mat
}

/** Half the width and the height, in metres, that the picture of each kind shows. */
const FRAME = [[5.6, 14], [5.6, 12], [5, 17]] as const

/** Photographs each kind of tree once from the side, so that a distant one costs two triangles instead of a heap of leaf cards. Kept as square roots, because eight bits are too few for dark greens. */
const portraits = (renderer: THREE.WebGLRenderer, crowns: THREE.BufferGeometry[], trunks: THREE.BufferGeometry[], foliage: THREE.Texture, bark: THREE.Texture) => {
  const W = 256, H = 512, shot = new THREE.WebGLRenderTarget(W * 3, H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 })
  const plain = (o: THREE.MeshBasicMaterialParameters) => { const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, ...o }); m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <colorspace_fragment>', 'gl_FragColor.rgb = sqrt(gl_FragColor.rgb);') }; return m }
  const leaves = plain({ map: foliage, alphaTest: 0.42, side: THREE.DoubleSide }), wood = plain({ map: bark })
  const stage = new THREE.Scene(), was = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear, shadow: renderer.shadowMap.enabled }
  renderer.setRenderTarget(shot); renderer.setClearColor(0x3a4a1c, 0); renderer.clear(); renderer.autoClear = false
  crowns.forEach((g, k) => {
    const [half, tall] = FRAME[k], eye = new THREE.OrthographicCamera(-half, half, tall, -0.6, 0.1, 60)
    eye.position.set(0, 0, 30); eye.updateMatrixWorld()
    stage.clear(); stage.add(new THREE.Mesh(trunks[k], wood), new THREE.Mesh(g, leaves))
    shot.viewport.set(W * k, 0, W, H); shot.scissor.set(W * k, 0, W, H); shot.scissorTest = true
    renderer.setRenderTarget(shot); renderer.render(stage, eye)
  })
  renderer.setRenderTarget(was.target); renderer.setClearColor(was.colour, was.alpha); renderer.autoClear = was.auto
  leaves.dispose(); wood.dispose()
  return shot.texture
}

export const forest = (tex: Textures, foliage: THREE.Texture) => {
  const bark = new THREE.MeshStandardMaterial({ map: tex('bark_c', 1.2), normalMap: tex('bark_n', 1.2, false), vertexColors: true, roughness: 0.95 })
  foliage.colorSpace = THREE.SRGBColorSpace
  foliage.anisotropy = 4
  const leaf = leafy(new THREE.MeshLambertMaterial({ map: foliage, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }),
    'transformed += normal * .05 * sin(uT * 1.9 + iw.x * .7 + position.y * 1.3) + vec3(.05, 0., .03) * sin(uT * .9 + iw.x * .3 + iw.z * .2) * position.y * .12;', true)
  // the machine drives through trees, so whatever is close to the lens thins out, trunk and all
  bark.onBeforeCompile = sh => { sh.uniforms.uClear = clearance; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uClear;').replace('#include <map_fragment>', `#include <map_fragment>\n${THIN}`) }
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: foliage, alphaTest: 0.4, side: THREE.DoubleSide })
  const group = new THREE.Group(), focus = { value: new THREE.Vector2(1e6, 1e6) }, reach = { value: 0 }
  const flat = new THREE.MeshLambertMaterial({ alphaTest: 0.36 })
  flat.onBeforeCompile = sh => {
    sh.uniforms.uFocus = focus; sh.uniforms.uReach = reach
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uFocus; uniform float uReach;')
      .replace('#include <beginnormal_vertex>', 'vec3 stand = instanceMatrix[3].xyz; vec2 look = normalize(cameraPosition.xz - stand.xz); vec3 side = vec3(look.y, 0., -look.x);\nvec3 objectNormal = normalize(side * normal.x + vec3(0., normal.y, 0.) + vec3(look.x, 0., look.y) * normal.z);')
      // up close the real tree stands there instead
      .replace('#include <begin_vertex>', 'vec3 transformed = (vec3(0., position.y, 0.) + side * position.x) * step(uReach, distance(stand.xz, uFocus));')
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec4 shot = texture2D(map, vMapUv); diffuseColor *= vec4(shot.rgb * shot.rgb, shot.a);')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a *= 1. + clamp(.3 * log2(max(length(dFdx(vMapUv * vec2(768., 512.))), length(dFdy(vMapUv * vec2(768., 512.))))), 0., 1.2);\n#include <alphatest_fragment>')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(.15, .18, .07);')
  }
  const crowns = SHAPES.map((_, k) => crown(k, true)), trunks = SHAPES.map((_, k) => trunk(k, true))
  const kinds = SHAPES.map((_, k) => {
    const all = campus.trees.filter(t => t[2] === k).map(([x, z, , s], i) => {
      const tint = 0.82 + ((i * 37) % 23) / 55, y = heightAt(x, z) - 0.1, tall = s * (0.9 + ((i * 13) % 10) / 40)
      return { x, z, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.4), new THREE.Vector3(s, tall, s)), still: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(s, tall, s)), c: new THREE.Color(tint * (0.88 + ((i * 11) % 7) / 40), tint * 0.86, tint * 0.86) }
    })
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow: boolean) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n))
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.count * 3).fill(1), 3)
      im.frustumCulled = false
      im.castShadow = shadow
      im.receiveShadow = true
      // leaves have holes, and holes are cheap only where something solid already stands in front
      im.renderOrder = 1
      if (shadow && mat === leaf) im.customDepthMaterial = depth
      group.add(im)
      return im
    }
    const cap = Math.min(all.length, 420), [half, tall] = FRAME[k], card = new THREE.PlaneGeometry(half * 2, tall + 0.6).translate(0, (tall - 0.6) / 2, 0)
    const n = card.attributes.normal, uv = card.attributes.uv
    for (let i = 0; i < 4; i++) { n.setXYZ(i, Math.sign(card.attributes.position.getX(i)) * 0.8, i < 2 ? 0.9 : -0.1, 0.75); uv.setX(i, (k + uv.getX(i)) / 3) }
    const far = make(card, flat, all.length, false)
    far.receiveShadow = false
    all.forEach((t, i) => { far.setMatrixAt(i, t.still); far.setColorAt(i, t.c) })
    return { all, near: [make(trunks[k], bark, cap, !settings.still), make(crowns[k], leaf, cap, !settings.still)], cap }
  })
  let lx = Infinity, lz = Infinity
  const update = (x: number, z: number) => {
    if (Math.hypot(x - lx, z - lz) < 5) return
    lx = x; lz = z
    focus.value.set(x, z); reach.value = settings.nearTrees
    for (const k of kinds) {
      let a = 0
      for (const t of k.all) if (Math.hypot(t.x - x, t.z - z) < settings.nearTrees && a < k.cap) { for (const im of k.near) { im.setMatrixAt(a, t.m); im.setColorAt(a, t.c) } a++ }
      for (const im of k.near) im.count = a
      // an empty range would send the whole buffer
      if (a) for (const im of k.near) for (const at of [im.instanceMatrix, im.instanceColor!] as THREE.InstancedBufferAttribute[]) { at.clearUpdateRanges(); at.addUpdateRange(0, a * at.itemSize); at.needsUpdate = true }
    }
  }
  /** Every tree at full size, for the one picture of all shadows. */
  const casters = () => {
    const all = new THREE.Group()
    kinds.forEach((k, i) => { for (const [geo, mat] of [[trunk(i, false), bark], [crowns[i], leaf]] as const) { const im = new THREE.InstancedMesh(geo, mat, k.all.length); im.frustumCulled = false; im.castShadow = true; if (mat === leaf) im.customDepthMaterial = depth; k.all.forEach((t, j) => im.setMatrixAt(j, t.m)); all.add(im) } })
    return all
  }
  /** Once the leaves have arrived. */
  const picture = (renderer: THREE.WebGLRenderer) => { flat.map?.dispose(); flat.map = portraits(renderer, crowns, trunks, foliage, bark.map!); flat.needsUpdate = true }
  return { group, update, casters, picture }
}

/** Tufts this screen can carry. Taken before anything lowers it for a slow phone, because the lawn may grow back later. */
const TUFTS = settings.grass
/** Tufts of real blades that travel with the player over anything the mask calls lawn. */
export const lawn = (density: (x: number, z: number) => number) => {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 128
  const g = c.getContext('2d')!, r = rng(5)
  for (let i = 0; i < 90; i++) {
    const x = 12 + r() * 232, h = 45 + r() * 75, lean = (r() - 0.5) * 46, l = 24 + r() * 26
    g.fillStyle = `hsl(${66 + r() * 30} ${26 + r() * 18}% ${l}%)`
    g.beginPath(); g.moveTo(x - 2.6, 128); g.quadraticCurveTo(x + lean * 0.2, 128 - h * 0.6, x + lean, 128 - h); g.quadraticCurveTo(x + lean * 0.3 + 3, 128 - h * 0.5, x + 2.6, 128); g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  const m = new Mesher()
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI, dx = Math.cos(a) * 0.42, dz = Math.sin(a) * 0.42
    m.quad([[-dx, 0, -dz], [dx, 0, dz], [dx, 0.3, dz], [-dx, 0.3, -dz]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1])
  }
  const n = Math.max(1, TUFTS), R = Math.sqrt(n / 4.2 / Math.PI) * 1.05, side = Math.ceil(R * 2) + 1, per = Math.max(1, Math.round(n / (side * side))), middle = { value: new THREE.Vector2() }
  // each tuft has a distance of its own at which it starts to rise, and takes its time: with one distance for all, a whole edge of grass shot up in front of whoever drives fast
  const mat = leafy(new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.35, side: THREE.DoubleSide }), `float ends = ${R.toFixed(2)} * (.45 + .55 * fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453)); transformed *= clamp((ends - distance(instanceMatrix[3].xz, uMiddle)) / ${(R * 0.45).toFixed(2)}, 0., 1.); transformed.xz += vec2(.05, .03) * uv.y * sin(uT * 2.2 + iw.x * 1.3 + iw.z);`), sway = mat.onBeforeCompile
  mat.onBeforeCompile = (sh, r) => { sway.call(mat, sh, r); sh.uniforms.uMiddle = middle; sh.vertexShader = 'uniform vec2 uMiddle;\n' + sh.vertexShader }
  const mesh = new THREE.InstancedMesh(m.geometry(), mat, side * side * per)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.renderOrder = 2
  const at = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3()
  const cell = (x: number, z: number, i: number) => { const s = Math.sin(x * 127.1 + z * 311.7 + i * 74.7) * 43758.5453; return s - Math.floor(s) }
  const wrapped = (v: number) => ((v % side) + side) % side
  /** Which square metre each group of tufts stands on. Moving on replants only the squares that came into reach. */
  const planted = new Int32Array(side * side * 2).fill(0x7fffffff)
  const update = (x: number, z: number) => {
    mesh.visible = settings.grass > 0
    if (!mesh.visible) return
    middle.value.set(x, z)
    const cx = Math.floor(x) - (side >> 1), cz = Math.floor(z) - (side >> 1), buffer = mesh.instanceMatrix
    let fresh = false
    for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
      const gx0 = cx + i, gz0 = cz + j, slot = wrapped(gx0) * side + wrapped(gz0)
      if (planted[slot * 2] === gx0 && planted[slot * 2 + 1] === gz0) continue
      planted[slot * 2] = gx0; planted[slot * 2 + 1] = gz0
      if (!fresh) { fresh = true; buffer.clearUpdateRanges() }
      for (let s = 0; s < per; s++) {
        const gx = gx0 + cell(gx0, gz0, s), gz = gz0 + cell(gx0, gz0, s + 9), grows = cell(gx0, gz0, s + 21) <= density(gx, gz)
        at.compose(p.set(gx, grows ? heightAt(gx, gz) - 0.02 : -99, gz), q.setFromAxisAngle(Y, cell(gx0, gz0, s + 5) * 6), sc.setScalar(grows ? 1 : 0).setY(grows ? 0.65 + 0.7 * cell(gx0, gz0, s + 3) : 0))
        mesh.setMatrixAt(slot * per + s, at)
      }
      buffer.addUpdateRange(slot * per * 16, per * 16)
    }
    if (fresh) buffer.needsUpdate = true
  }
  return { mesh, update }
}
