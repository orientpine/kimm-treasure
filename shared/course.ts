import type { Pt } from './campus'

/** Places to pass in this order, anywhere inside their circle; the last one is the finish. */
export type Stop = { name: string; at: Pt; r: number }
/** Unit vector the machines look along at the start. */
export const START = { at: [-226, 161.5] as Pt, face: [0.95, -0.312] as Pt }
export const STOPS: Stop[] = [
  { name: 'L4·L5동', at: [-72, -71], r: 11 },
  { name: 'S5동', at: [235, -92], r: 11 },
  { name: 'S7동', at: [97, -196], r: 11 },
  { name: '테스트베드', at: [166, -306], r: 11 },
  { name: '본관', at: [45, 3], r: 11 },
  { name: '기숙사 언덕', at: [40, 212], r: 11 },
  { name: '정문', at: [-190, 149], r: 10 },
]
/** Where a race goes. laid: things put on the way for this race alone; a race against the clock has none. */
export type Track = { start: { at: Pt; face: Pt }; stops: Stop[]; laid?: Laid }
/** Looks up what was laid near a spot. Kept apart from the campus itself, which is the same in every race. */
export type Laid = { touch: (x: number, z: number, r: number, hit: (nx: number, nz: number, deep: number) => void, ram: boolean) => void
  /** Parked cars of the campus that are not there this time, or were pushed away. */
  gone: Set<number> }
export const SOLO: Track = { start: START, stops: STOPS }
export const COURSE = { id: 'campus', name: '캠퍼스 일주' }
