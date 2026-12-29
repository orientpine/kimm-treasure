/** Racing together earns stars and a title, kept on this device only; prizes are for time trials. */
const TITLES: [number, string][] = [[0, '견습 기사'], [5, '운전원'], [15, '반장'], [30, '현장소장'], [60, '공장장'], [120, '명장']]
export const earn = (place: number) => Math.max(0, 4 - place)
export const titleOf = (stars: number) => TITLES.filter(t => t[0] <= stars).at(-1)![1]
export const nextTitle = (stars: number) => { const n = TITLES.find(t => t[0] > stars); return n ? `${n[1]}까지 별 ${n[0] - stars}개` : '가장 높은 칭호예요' }
