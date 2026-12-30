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
export const COURSE = { id: 'campus', name: '캠퍼스 일주' }
