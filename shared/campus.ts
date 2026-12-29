import raw from './campus.json'

export type Pt = [number, number]
export type WallStyle = 'stone' | 'panel' | 'slab' | 'metal' | 'dorm' | 'dark' | 'lab' | 'none'
export type Building = { code: string; old: string; poly: Pt[]; h: number; floors: number; style: WallStyle; roof: string; door?: Pt }
export type Course = { id: string; name: string; stops: string[]; length: number }
export type Campus = {
  px: [number, number, number]
  buildings: Building[]
  neighbours: Building[]
  roads: { w: number; kind: string; pts: Pt[] }[]
  city: { w: number; pts: Pt[] }[]
  parks: { poly: Pt[]; rows: [number, number, number, number][] }[]
  yard: { o: Pt; u: Pt; mound: Pt; parts: Record<'south' | 'west' | 'north' | 'east' | 'cabin' | 'shedNorth' | 'shedBack' | 'shedSouth' | 'shedFront' | 'store' | 'digger' | 'glassA' | 'glassB', [number, number, number, number]> }
  gatehouse: [number, number, number, number]
  bound: Pt[]
  spawn: Pt
  gate: Pt
  courses: Course[]
  trees: [number, number, number, number][]
  cars: [number, number, number, number][]
  stream: Pt[]
  /** surroundings first, then the finer play area; heights in cm, each relative to the one before */
  heights: { x0: number; z0: number; step: number; nx: number; nz: number; delta: number[] }[]
}
export type Grid = { x0: number; z0: number; step: number; nx: number; nz: number; y: Float32Array }

export const campus = raw as unknown as Campus

export const [far, near] = campus.heights.map(({ delta, ...g }): Grid => {
  let cm = 0
  return { ...g, y: Float32Array.from(delta, d => (cm += d) / 100) }
})
export const onGrid = (g: Grid, x: number, z: number) => x >= g.x0 && z >= g.z0 && x <= g.x0 + (g.nx - 1) * g.step && z <= g.z0 + (g.nz - 1) * g.step

export const inPoly = (x: number, z: number, poly: Pt[]) => {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit
  }
  return hit
}

export const edgeDist = (x: number, z: number, poly: Pt[]) => {
  let best = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i]
    const dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return best
}

export const heightAt = (x: number, z: number) => {
  const { x0, z0, step, nx, nz, y: data } = onGrid(near, x, z) ? near : far
  const fx = Math.max(0, Math.min(nx - 1.001, (x - x0) / step)), fz = Math.max(0, Math.min(nz - 1.001, (z - z0) / step))
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * nx + i
  const b = data[o + nx], d = data[o + 1]
  // same diagonal as the terrain mesh, so feet and road paint sit exactly on the rendered surface
  return u + v <= 1 ? data[o] + (d - data[o]) * u + (b - data[o]) * v : data[o + nx + 1] + (b - data[o + nx + 1]) * (1 - u) + (d - data[o + nx + 1]) * (1 - v)
}

/** Test bed frame: s metres north-east along the yard, t metres towards the boulevard. */
export const yardAt = (s: number, t: number): Pt => {
  const { o, u } = campus.yard
  return [o[0] + u[0] * s + u[1] * t, o[1] + u[1] * s - u[0] * t]
}

export const doorOf = (code: string): Pt => {
  if (code === 'GATE') return campus.gate
  const door = campus.buildings.find(b => b.code === code)?.door
  if (!door) throw new Error(`no door for ${code}`)
  return door
}
export const stopName = (code: string) => (code === 'GATE' ? '정문' : `${code}동`)
