import * as THREE from 'three'
import { heightAt } from '../../shared/campus'
import { STOPS } from '../../shared/course'

/** A faint curtain of light round the next stop, draped over the ground; nothing else is added to the campus. */
export const stops = () => {
  const group = new THREE.Group(), fade = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!, f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = f; g.fillRect(0, 0, 4, 64); return new THREE.CanvasTexture(c) })()
  const light = new THREE.MeshBasicMaterial({ color: 0xffd84a, map: fade, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
  const all = STOPS.map(({ at, r }) => {
    const n = 48, pos: number[] = [], uv: number[] = [], idx: number[] = []
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, x = at[0] + Math.cos(a) * r, z = at[1] + Math.sin(a) * r, y = heightAt(x, z); pos.push(x, y - 0.2, z, x, y + 3.4, z); uv.push(0, 0, 0, 1); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
    const g = new THREE.BufferGeometry().setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    const m = new THREE.Mesh(g, light); m.visible = false; group.add(m)
    return m
  })
  return { group, show: (next: number) => all.forEach((m, i) => { m.visible = i === next }) }
}
