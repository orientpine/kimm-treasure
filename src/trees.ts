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
    if (dissolve) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uClear;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat far = length(vViewPosition); if (far < uClear && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > smoothstep(uClear * .62, uClear, far)) discard;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <alphatest_fragment>', `diffuseColor.a *= 1. + clamp(.35 * log2(max(length(dFdx(vMapUv * 2048.)), length(dFdy(vMapUv * 2048.)))), 0., 1.4);\n#include <alphatest_fragment>`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(.15, .18, .07);')
  }
  return mat
}

export const forest = (tex: Textures, foliage: THREE.Texture) => {
  const bark = new THREE.MeshStandardMaterial({ map: tex('bark_c', 1.2), normalMap: tex('bark_n', 1.2, false), vertexColors: true, roughness: 0.95 })
  foliage.colorSpace = THREE.SRGBColorSpace
  foliage.anisotropy = 4
  const leaf = leafy(new THREE.MeshLambertMaterial({ map: foliage, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }),
    'transformed += normal * .05 * sin(uT * 1.9 + iw.x * .7 + position.y * 1.3) + vec3(.05, 0., .03) * sin(uT * .9 + iw.x * .3 + iw.z * .2) * position.y * .12;', true)
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: foliage, alphaTest: 0.4, side: THREE.DoubleSide })
  const group = new THREE.Group()
  const kinds = SHAPES.map((_, k) => {
    const all = campus.trees.filter(t => t[2] === k).map(([x, z, , s], i) => {
      const tint = 0.82 + ((i * 37) % 23) / 55
      return { x, z, m: new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - 0.1, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.4), new THREE.Vector3(s, s * (0.9 + ((i * 13) % 10) / 40), s)), c: new THREE.Color(tint * (0.88 + ((i * 11) % 7) / 40), tint * 0.86, tint * 0.86) }
    })
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow: boolean) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n))
      im.frustumCulled = false
      im.castShadow = shadow
      im.receiveShadow = true
      if (shadow && mat === leaf) im.customDepthMaterial = depth
      group.add(im)
      return im
    }
    const cap = Math.min(all.length, 420)
    return { all, near: [make(trunk(k, true), bark, cap, true), make(crown(k, true), leaf, cap, true)], far: [make(trunk(k, false), bark, all.length, false), make(crown(k, false), leaf, all.length, false)], cap }
  })
  let lx = Infinity, lz = Infinity
  const update = (x: number, z: number) => {
    if (Math.hypot(x - lx, z - lz) < 6) return
    lx = x; lz = z
    for (const k of kinds) {
      let a = 0, b = 0
      for (const t of k.all) {
        const near = a < k.cap && Math.hypot(t.x - x, t.z - z) < settings.nearTrees
        for (const im of near ? k.near : k.far) { im.setMatrixAt(near ? a : b, t.m); im.setColorAt(near ? a : b, t.c) }
        if (near) a++; else b++
      }
      k.near.forEach(im => { im.count = a }); k.far.forEach(im => { im.count = b })
      for (const im of [...k.near, ...k.far]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true }
    }
  }
  return { group, update }
}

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
  const n = settings.grass, mesh = new THREE.InstancedMesh(m.geometry(), leafy(new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.35, side: THREE.DoubleSide }), 'transformed.xz += vec2(.05, .03) * uv.y * sin(uT * 2.2 + iw.x * 1.3 + iw.z);'), Math.max(1, n))
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  const R = Math.sqrt(n / 4.2 / Math.PI) * 1.05, side = Math.ceil(R * 2), per = n / (side * side), mat = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3()
  let lx = Infinity, lz = Infinity
  const cell = (x: number, z: number, i: number) => { const s = Math.sin(x * 127.1 + z * 311.7 + i * 74.7) * 43758.5453; return s - Math.floor(s) }
  const update = (x: number, z: number) => {
    if (!settings.grass) { mesh.visible = false; return }
    if (Math.hypot(x - lx, z - lz) < 1.5) return
    lx = x; lz = z
    let k = 0
    const cx = Math.floor(x), cz = Math.floor(z), h = side >> 1
    for (let i = -h; i <= h; i++) for (let j = -h; j <= h; j++) for (let s = 0; s < Math.ceil(per); s++) {
      if (k >= n) break
      const gx = cx + i + cell(cx + i, cz + j, s), gz = cz + j + cell(cx + i, cz + j, s + 9), d = Math.hypot(gx - x, gz - z)
      if (d > R || cell(cx + i, cz + j, s + 21) > density(gx, gz)) continue
      const f = Math.min(1, (R - d) / 5) * (0.65 + 0.7 * cell(cx + i, cz + j, s + 3))
      mat.compose(p.set(gx, heightAt(gx, gz) - 0.02, gz), q.setFromAxisAngle(Y, cell(cx + i, cz + j, s + 5) * 6), sc.set(1, f, 1))
      mesh.setMatrixAt(k++, mat)
    }
    mesh.count = k
    mesh.instanceMatrix.needsUpdate = true
  }
  return { mesh, update }
}
