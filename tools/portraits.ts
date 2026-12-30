import * as THREE from 'three'
import { MACHINES } from '../shared/machines'
import { build } from '../src/kart/machines'

/** Draws public/machines.webp, the row of small pictures one picks a machine from. Bundle this for a browser, open it, and save what window.sheet holds after a machine has changed its looks. */
const W = 216, H = 144, n = MACHINES.length, renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setSize(W * n, H); renderer.setScissorTest(true); renderer.toneMapping = THREE.ACESFilmicToneMapping
for (let k = 0; k < n; k++) {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff2dc, 3.4), cam = new THREE.PerspectiveCamera(24, W / H, 0.1, 50), m = build(k, k % 4)
  sun.position.set(3, 8, 7); scene.add(sun, new THREE.HemisphereLight(0xdfecff, 0x8a8578, 1.9), m.root)
  for (let i = 0; i < 40; i++) { m.body.position.y = 0; m.pose({ go: k === 1 ? 0.11 : 0, pace: k === 1 ? 1 : 0.1, steer: 0, drift: 0, air: false, boost: false, squash: 0, time: 1, dt: 0.016, rough: false, leap: false }) }
  m.root.rotation.y = -0.7; cam.position.set(0, 2.7, 7.4); cam.lookAt(0, 1.16, 0)
  renderer.setViewport(W * k, 0, W, H); renderer.setScissor(W * k, 0, W, H); renderer.render(scene, cam)
}
Object.assign(window, { sheet: renderer.domElement.toDataURL('image/webp', 0.86) })
