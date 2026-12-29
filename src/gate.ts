import * as THREE from 'three'
import { campus, heightAt, type Pt } from '../shared/campus'
import type { Textures } from './ground'
import { Mesher, type RGB, type V3 } from './mesher'

/** Paints a sign face; size in metres, drawn at 64 px per metre or whatever fits 2048. */
export const board = (w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) => {
  const c = document.createElement('canvas'), k = Math.min(64, 2048 / w)
  c.width = Math.round(w * k); c.height = Math.round(h * k)
  draw(c.getContext('2d')!, c.width, c.height)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }))
}
export const FONT = '"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif'

const STONE: RGB = [1.02, 1.01, 0.98], GREY: RGB = [0.5, 0.5, 0.49], DARK: RGB = [0.1, 0.12, 0.13]

/** A dark plate with part of a gear wheel on it; the wheel's centre is given in plate widths and heights. */
const gear = (cx: number, cy: number, size: number) => (g: CanvasRenderingContext2D, W: number, H: number) => {
  g.fillStyle = '#2a2122'; g.fillRect(0, 0, W, H)
  const r = W * size, n = 30
  g.translate(W * cx, H * cy); g.fillStyle = g.strokeStyle = '#86817f'
  g.beginPath()
  for (let i = 0; i < n; i++) {
    const t = (k: number, q: number): [number, number] => { const a = ((i + k) / n) * Math.PI * 2; return [Math.cos(a) * r * q, Math.sin(a) * r * q] }
    g.lineTo(...t(0.08, 0.9)); g.lineTo(...t(0.2, 1)); g.lineTo(...t(0.5, 1)); g.lineTo(...t(0.62, 0.9))
  }
  g.closePath(); g.arc(0, 0, r * 0.76, 0, Math.PI * 2, true); g.fill()
  g.lineWidth = r * 0.02; g.beginPath(); g.arc(0, 0, r * 0.7, 0, 7); g.stroke()
  g.lineWidth = r * 0.09; g.beginPath(); g.arc(0, 0, r * 0.45, 0, 7); g.stroke()
}

/**
 * The main gate as rebuilt in 2026, after public street views of September 2026: a pair of white stone fins on each side
 * of the road with gear plates between them, low name walls, and a stone beam that runs on beside the road.
 */
export const gate = (tex: Textures) => {
  const group = new THREE.Group(), posts: Pt[] = [], stone = new Mesher(), dark = new Mesher()
  const [gx, gz] = campus.gate, ux = 0.944, uz = -0.331, yaw = Math.atan2(-uz, ux)
  /** along: metres into the campus from the start line; right: metres to the right of the road centre */
  const at = (along: number, right: number): Pt => [gx - 0.6 + ux * along - uz * right, gz - 1.4 + uz * along + ux * right]
  const block = (m: Mesher, a: number, r: number, w: number, d: number, lo: number, hi: number, c: RGB, y?: number) => { const [x, z] = at(a, r), g = y ?? heightAt(x, z); m.box(x, g + lo, z, w, hi - lo, d, yaw, c) }
  const solid = (a0: number, a1: number, r0: number, r1: number) => {
    const n = Math.max(1, Math.ceil((a1 - a0) / 1.1)), k = Math.max(1, Math.ceil((r1 - r0) / 1.1))
    for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) if (!i || !j || i === n || j === k) posts.push(at(a0 + ((a1 - a0) * i) / n, r0 + ((r1 - r0) * j) / k))
  }
  /** Stone fin whose top falls towards the campus. */
  const fin = (r: number, front: number, back: number) => {
    const w = 0.8, L = 3.2, [x, z] = at(0, r), y = heightAt(x, z)
    const p = (a: number, o: number, h: number): V3 => { const q = at(a, r + o); return [q[0], y + h, q[1]] }
    const side: V3 = [-uz, 0, ux], left: V3 = [uz, 0, -ux], fwd: V3 = [ux, 0, uz], back3: V3 = [-ux, 0, -uz], a0 = -L / 2, a1 = L / 2, o = w / 2
    const uv = (l: number, h0: number, h1: number): [number, number][] => [[0, -1], [l, -1], [l, h1], [0, h0]]
    stone.quad([p(a0, o, -1), p(a1, o, -1), p(a1, o, back), p(a0, o, front)], side, uv(L, front, back), STONE)
    stone.quad([p(a0, -o, -1), p(a1, -o, -1), p(a1, -o, back), p(a0, -o, front)], left, uv(L, front, back), STONE)
    stone.quad([p(a0, -o, -1), p(a0, o, -1), p(a0, o, front), p(a0, -o, front)], back3, uv(w, front, front), STONE)
    stone.quad([p(a1, -o, -1), p(a1, o, -1), p(a1, o, back), p(a1, -o, back)], fwd, uv(w, back, back), STONE)
    const l = Math.hypot(L, front - back)
    stone.quad([p(a0, -o, front), p(a0, o, front), p(a1, o, back), p(a1, -o, back)], [(ux * (front - back)) / l, L / l, (uz * (front - back)) / l], uv(w, l, l), STONE)
    solid(a0, a1, r - 0.1, r + 0.1)
  }
  const face = (mesh: THREE.Mesh, a: number, r: number, y: number) => {
    const [x, z] = at(a, r)
    mesh.position.set(x, y, z); mesh.rotation.y = Math.atan2(-ux, -uz)
    group.add(mesh)
  }
  const plates = [gear(0.1, -0.1, 0.85), gear(1, 1.2, 1), gear(0.95, 0.1, 0.95)].map(draw => { const b = board(2.24, 1.7, draw); return new THREE.InstancedMesh(b.geometry, b.material, 4) })
  group.add(...plates)
  for (const s of [-1, 1]) {
    const inner = s * 9, outer = s * 12.1, mid = s * 10.55, base = heightAt(...at(0, mid))
    fin(inner, 10.4, 8.9); fin(outer, 10.9, 9.2)
    for (let k = 0; k < 3; k++) {
      const y = 4.3 + k * 1.95
      block(dark, -0.7, mid, 0.3, 2.3, y, y + 1.78, [0.09, 0.075, 0.075], base)
      block(stone, -0.7, mid, 0.5, 2.3, y - 0.17, y, STONE, base)
      for (const [j, a, n] of [[0, -0.87, -1], [1, -0.53, 1]]) {
        const [x, z] = at(a, mid)
        plates[k].setMatrixAt((s + 1) + j, new THREE.Matrix4().makeRotationY(Math.atan2(ux * n, uz * n)).setPosition(x, base + y + 0.89, z))
      }
    }
    block(stone, 0.3, mid, 0.9, 2.3, 0, 4.1, STONE, base - 0.6)
    const wall = s * 17.4
    block(stone, 0, wall, 0.8, 9.8, -1, 2.5, STONE, base); block(stone, 0, wall, 1, 10, 2.5, 2.62, STONE, base)
    solid(-0.2, 0.2, Math.min(s * 12.6, s * 22.2), Math.max(s * 12.6, s * 22.2))
    block(dark, -0.42, wall, 0.1, 6.6, 0.95, 2.05, DARK, base)
    face(board(6.5, 1, (g, W, H) => {
      g.fillStyle = '#20262b'; g.fillRect(0, 0, W, H); g.fillStyle = '#f3f3f1'; g.textBaseline = 'middle'
      g.font = `900 ${H * 0.52}px Arial`; g.fillText('KIMM', H * 0.35, H * 0.52, H * 1.6)
      if (s < 0) { g.font = `800 ${H * 0.5}px ${FONT}`; g.fillText('한국기계연구원', H * 2.15, H * 0.53, W - H * 2.5) }
      else { g.font = `700 ${H * 0.27}px Arial`; g.fillText('KOREA INSTITUTE OF', H * 2.15, H * 0.34); g.fillText('MACHINERY & MATERIALS', H * 2.15, H * 0.68) }
    }), -0.48, wall, base + 1.5)
  }
  // the beam: level, so it stands lower above the road as the road climbs
  const top = heightAt(...at(6, 9)) + 5, len = 47
  block(stone, 1.6 + len / 2, 9, len, 1.1, top - 1.15, top, STONE, 0); block(stone, 1.6 + len / 2, 9, len, 1.3, top, top + 0.1, STONE, 0)
  for (const a of [7.4, 22]) { const [x, z] = at(a, 9), g = heightAt(x, z); stone.box(x, g - 1, z, 1.5, top - g, 1.1, yaw, STONE); solid(a - 0.5, a + 0.5, 8.9, 9.1) }
  const a0 = 43, floor = heightAt(...at(a0, 9)); block(stone, a0 + 2.8, 9, 5.6, 1.1, floor - 1, top - 1.15, STONE, 0); solid(a0, a0 + 5.6, 8.9, 9.1)
  // grey pavilion under a thin roof behind it
  const py = heightAt(...at(32, 13))
  block(dark, 32, 13, 14, 5.4, py - 1, py + 3.1, GREY, 0); block(stone, 32, 12.4, 16.4, 7.4, py + 3.1, py + 3.4, STONE, 0); solid(25, 39, 10.6, 15.4)

  for (const p of plates) p.computeBoundingSphere()
  const wall = new THREE.Mesh(stone.geometry(), new THREE.MeshStandardMaterial({ map: tex('tile_c', 5.6), normalMap: tex('tile_n', 5.6, false), vertexColors: true, roughness: 0.75 }))
  const plain = new THREE.Mesh(dark.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }))
  for (const m of [wall, plain]) { m.castShadow = m.receiveShadow = true; group.add(m) }
  return { group, posts }
}
