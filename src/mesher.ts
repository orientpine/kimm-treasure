import * as THREE from 'three'

export type V3 = [number, number, number]
export type RGB = [number, number, number]

/** Collects loose quads and polygons into one indexed buffer. */
export class Mesher {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  col: number[] = []
  idx: number[] = []

  /** Corners in ring order; winding is fixed so the face looks along n. */
  quad(p: [V3, V3, V3, V3], n: V3, uv: [number, number][], c: RGB) {
    const o = this.pos.length / 3
    const [a, b, , d] = p
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    const facing = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2]
    for (let i = 0; i < 4; i++) { this.pos.push(...p[i]); this.nor.push(...n); this.uv.push(...uv[i]); this.col.push(...c) }
    this.idx.push(...(facing > 0 ? [o, o + 1, o + 2, o, o + 2, o + 3] : [o, o + 2, o + 1, o, o + 3, o + 2]))
  }

  flat(poly: [number, number][], y: number, c: RGB, up = 1) {
    const o = this.pos.length / 3
    const pts = poly.map(p => new THREE.Vector2(p[0], p[1]))
    for (const p of poly) { this.pos.push(p[0], y, p[1]); this.nor.push(0, up, 0); this.uv.push(p[0], p[1]); this.col.push(...c) }
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const cross = (pts[j].x - pts[i].x) * (pts[k].y - pts[i].y) - (pts[j].y - pts[i].y) * (pts[k].x - pts[i].x)
      this.idx.push(...(cross * up < 0 ? [o + i, o + j, o + k] : [o + i, o + k, o + j]))
    }
  }

  /** Box standing on y, turned by yaw. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, c: RGB) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw)
    const at = (lx: number, ly: number, lz: number): V3 => [x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs]
    const dir = (lx: number, lz: number): V3 => [lx * cs + lz * sn, 0, -lx * sn + lz * cs]
    const a = w / 2, b = d / 2
    const side = (x1: number, z1: number, x2: number, z2: number, n: V3, len: number) =>
      this.quad([at(x1, 0, z1), at(x2, 0, z2), at(x2, h, z2), at(x1, h, z1)], n, [[0, y], [len, y], [len, y + h], [0, y + h]], c)
    side(-a, b, a, b, dir(0, 1), w); side(a, -b, -a, -b, dir(0, -1), w); side(a, b, a, -b, dir(1, 0), d); side(-a, -b, -a, b, dir(-1, 0), d)
    this.quad([at(-a, h, -b), at(-a, h, b), at(a, h, b), at(a, h, -b)], [0, 1, 0], [[0, 0], [0, d], [w, d], [w, 0]], c)
    this.quad([at(-a, 0, -b), at(-a, 0, b), at(a, 0, b), at(a, 0, -b)], [0, -1, 0], [[0, 0], [0, d], [w, d], [w, 0]], c)
  }

  get empty() { return this.idx.length === 0 }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1))
    return g
  }
}

export const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
