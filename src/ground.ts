import * as THREE from 'three'
import { campus, far, heightAt, near, onGrid, type Pt } from '../shared/campus'
import { Mesher, type RGB } from './mesher'
import { quality } from './quality'

export type Textures = (name: string, metres: number, color?: boolean) => THREE.Texture

const [OX, OY, S] = campus.px

export const smooth = (pts: Pt[], times = 2): Pt[] => {
  for (let k = 0; k < times; k++) {
    const q: Pt[] = [pts[0]]
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    pts = [...q, pts[pts.length - 1]]
  }
  return pts
}

export const terrain = (tex: Textures, mask: THREE.Texture) => {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], n = new THREE.Vector3()
  for (const g of [far, near]) {
    const { x0, z0, step, nx, nz } = g, base = pos.length / 3
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const o = base + j * nx + i, x = x0 + i * step, z = z0 + j * step
      pos.push(x, g.y[j * nx + i], z)
      n.set(heightAt(x - step, z) - heightAt(x + step, z), step * 2, heightAt(x, z - step) - heightAt(x, z + step)).normalize()
      nor.push(n.x, n.y, n.z)
      if (i < nx - 1 && j < nz - 1 && !(g === far && onGrid(near, x + step / 2, z + step / 2))) idx.push(o, o + nx, o + 1, o + nx, o + nx + 1, o + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setIndex(idx)
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 })
  mask.colorSpace = THREE.NoColorSpace
  mask.flipY = false
  const uniforms = {
    tMask: { value: mask }, tA: { value: tex('asphalt_c', 1) }, tG: { value: tex('grass_c', 1) }, tP: { value: tex('paver_c', 1) }, tF: { value: tex('forest_c', 1) },
    ...(quality.phone ? {} : { nA: { value: tex('asphalt_n', 1, false) }, nG: { value: tex('grass_n', 1, false) }, nP: { value: tex('paver_n', 1, false) } }),
  }
  // the ground fills half the screen, and on a phone looking up eleven pictures for every pixel of it cost a quarter of each frame: one layer without relief has to do there
  const twice = (pic: string, a: string, b: string, part: string) => (quality.phone ? `texture2D(${pic}, p / ${a}).rgb` : `mix(texture2D(${pic}, p / ${a}).rgb, texture2D(${pic}, p.yx / ${b}).rgb, ${part})`)
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW; uniform sampler2D tMask, tA, tG, tP, tF, nA, nG, nP; vec4 wA; vec3 gN;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec2 p = vW.xz; vec2 muv = vec2(p.x / ${S} + ${OX}, p.y / ${S} + ${OY}) / 1792.;
        float inMap = step(0., muv.x) * step(muv.x, 1.) * step(0., muv.y) * step(muv.y, 1.);
        vec3 m = mix(vec3(0., 0., 1.), texture2D(tMask, muv).rgb, inMap);
        float wob = (vn(p * 1.7) - .5) * .22 + (vn(p * .45) - .5) * .12;
        float e = max(fwidth(m.r), .006); float road = smoothstep(.5 - e, .5 + e, m.r), pav = smoothstep(.42, .58, m.g + wob * .5) * (1. - road);
        float forest = smoothstep(.3, .75, m.b + wob * 1.6) * (1. - road) * (1. - pav);
        float grass = max(0., 1. - road - pav - forest);
        float big = vn(p * .035) * .6 + vn(p * .11) * .4;
        vec3 cA = ${twice('tA', '5.', '17.', '.45')} * mix(.5, .64, big) * vec3(.97, 1., 1.05);
        vec3 cG = ${twice('tG', '2.6', '9.7', '.4')}; cG = pow(cG, vec3(.92)) * vec3(.78, 1.12, .5) * mix(.72, 1.15, big);
        vec3 cP = texture2D(tP, p / 2.4).rgb; cP = mix(vec3(dot(cP, vec3(.33))), cP, .12) * vec3(.97, .99, 1.02) * mix(1.5, 1.75, big);
        vec3 cF = ${twice('tF', '3.4', '11.', '.4')} * vec3(.62, .72, .46) * mix(.6, 1., big);
        cF = mix(cF, mix(vec3(.035, .06, .018), vec3(.085, .12, .035), vn(p * .09) * .6 + vn(p * .31) * .4), max(1. - inMap, smoothstep(140., 320., length(vViewPosition))));
        float curb = smoothstep(.42 - e, .42 + e, m.r);
        diffuseColor.rgb = cA * road + cP * pav + cG * grass + cF * forest;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .61, .58), curb * .75 * (1. - road));
        ${quality.phone ? '' : 'gN = (texture2D(nA, p / 5.).xyz * road + texture2D(nP, p / 2.4).xyz * pav + texture2D(nG, p / 2.6).xyz * (grass + forest)) * 2. - 1.;'}`)
      .replace('#include <normal_fragment_maps>', quality.phone ? '' : 'vec3 wn = normalize(vec3(gN.x, gN.z * 1.4, -gN.y)); normal = normalize(normal + (viewMatrix * vec4(wn - vec3(0., 1., 0.), 0.)).xyz * .8);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.97, .86, road);')
  }
  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  return mesh
}

/** Where a blade of grass may grow: reads the same mask the ground is painted with. */
export const grassMask = (image: CanvasImageSource) => {
  const c = document.createElement('canvas')
  c.width = c.height = 896
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(image, 0, 0, 896, 896)
  const px = g.getImageData(0, 0, 896, 896).data
  return (x: number, z: number) => {
    const u = Math.floor(((x / S + OX) / 1792) * 896), v = Math.floor(((z / S + OY) / 1792) * 896)
    if (u < 0 || v < 0 || u > 895 || v > 895) return 0
    const o = (v * 896 + u) * 4
    return px[o] + px[o + 1] > 60 ? 0 : 1 - px[o + 2] / 400
  }
}

const WHITE: RGB = [0.86, 0.86, 0.84], YELLOW: RGB = [0.9, 0.62, 0.08]

/** Lane lines, crossings and parking bays, laid on the terrain. */
export const paint = () => {
  const m = new Mesher()
  const strip = (a: Pt, b: Pt, w: number, c: RGB) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 3))
    const sx = (-(b[1] - a[1]) / L) * (w / 2), sz = ((b[0] - a[0]) / L) * (w / 2)
    for (let i = 0; i < n; i++) {
      const at = (t: number, s: number): [number, number, number] => {
        const x = a[0] + (b[0] - a[0]) * t + sx * s, z = a[1] + (b[1] - a[1]) * t + sz * s
        return [x, heightAt(x, z) + 0.025, z]
      }
      m.quad([at(i / n, -1), at((i + 1) / n, -1), at((i + 1) / n, 1), at(i / n, 1)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], c)
    }
  }
  const along = (pts: Pt[], off: number, on: number, gap: number, w: number, c: RGB, from = 0, to = Infinity) => {
    let run = 0
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az)
      if (!L) continue
      const nx = -(bz - az) / L, nz = (bx - ax) / L
      for (let s = 0; s < L; ) {
        const phase = (run + s) % (on + gap), isOn = phase < on
        const e = Math.min(L, s + (isOn ? on - phase : on + gap - phase) + 1e-3)
        if (isOn && run + s > from && run + e < to) strip([ax + ((bx - ax) * s) / L + nx * off, az + ((bz - az) * s) / L + nz * off], [ax + ((bx - ax) * e) / L + nx * off, az + ((bz - az) * e) / L + nz * off], w, c)
        s = e
      }
      run += L
    }
  }
  const length = (pts: Pt[]) => pts.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0)
  const zebra = (pts: Pt[], at: number, w: number) => {
    let run = 0
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az)
      if (run + L > at && L) {
        const t = (at - run) / L, x = ax + (bx - ax) * t, z = az + (bz - az) * t, dx = (bx - ax) / L, dz = (bz - az) / L
        for (let s = -w / 2 + 0.6; s < w / 2 - 0.3; s += 1) strip([x - dz * s - dx * 1.7, z + dx * s - dz * 1.7], [x - dz * s + dx * 1.7, z + dx * s + dz * 1.7], 0.5, WHITE)
        return
      }
      run += L
    }
  }
  for (const [i, r] of campus.roads.entries()) {
    if (r.kind !== 'main') continue
    const L = length(r.pts)
    if (i === 0) {
      for (const o of [-0.16, 0.16]) along(r.pts, o, 6, 0, 0.12, YELLOW, 22, L - 14)
      for (const o of [-1, 1]) { along(r.pts, o * 2.75, 3, 5, 0.12, WHITE, 24, 300); along(r.pts, o * (r.w / 2 - 0.35), 6, 0, 0.12, YELLOW, 22, L - 14) }
    } else along(r.pts, 0, 3, 3, 0.14, YELLOW, 12, L - 10)
    for (const at of [16, L * 0.5, L - 14]) if (L > 60) zebra(r.pts, at, r.w)
  }
  for (const [i, r] of campus.city.entries()) {
    if (i === 2) { along(r.pts, 0, 6, 0, 0.18, YELLOW); continue }
    along(r.pts, 0.25, 6, 0, 0.15, YELLOW)
    along(r.pts, -0.25, 6, 0, 0.15, YELLOW)
    for (const o of [r.w / 4, -r.w / 4]) along(r.pts, o, 4, 6, 0.15, WHITE)
  }
  for (const p of campus.parks) for (const [x1, z1, x2, z2] of p.rows) {
    const L = Math.hypot(x2 - x1, z2 - z1), n = Math.floor(L / 2.6), dx = (x2 - x1) / L, dz = (z2 - z1) / L
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * L, x = x1 + dx * t, z = z1 + dz * t
      strip([x - dz * 2.5, z + dx * 2.5], [x + dz * 2.5, z - dx * 2.5], 0.12, WHITE)
    }
  }
  const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
  mesh.receiveShadow = true
  return mesh
}

