import * as THREE from 'three'
import { build } from './machines'

/** ?zoo: the four machines side by side on the start line. */
export const zoo = (scene: THREE.Scene, x: number, y: number, z: number) => { for (let i = 0; i < 8; i++) { const m = build(i, i); m.root.position.set(x + (i % 4) * 2.6, y, z + (i > 3 ? 3 : 0)); m.root.rotation.y = i > 3 ? 2.5 : -0.7; m.pose({ go: 0.3, pace: 0.5, steer: 0, drift: 0, air: false, boost: false, squash: 0, time: 1, dt: 1 }); scene.add(m.root) } }
