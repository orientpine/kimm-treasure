import { heightAt } from '../../shared/campus'
import { speedOf, type Feel, type Input, type Kart } from '../../shared/kart'

/** One small sign for each machine's gift, in the order of MACHINES. */
const SIGNS = [
  'M3 9h18M6 14c2 3 10 3 12 0M9 18c1 1.5 5 1.5 6 0', 'M12 4v7M12 11l-4 8M12 11l5 7M7 9l5-2 5 2M19 3v18', 'M12 5l2 3 4-1-1 4 3 2-3 2 1 4-4-1-2 3-2-3-4 1 1-4-3-2 3-2-1-4 4 1z', 'M4 8h10a3 3 0 1 0-3-3M4 12h14a3 3 0 1 1-3 3M4 16h7',
  'M3 12h9M9 8l4 4-4 4M16 6l5 3v7l-5 2z', 'M4 19l5-7 4 3 7-10M15 5h5v5', 'M6 20v-7a6 6 0 0 1 12 0M14 9l4 4 4-4', 'M3 19c3-10 9-12 18-12M16 3l5 4-5 4',
]
export const sign = (kind: number) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SIGNS[kind]}"/></svg>`

/** Whether the gift is at work right now. shoved: a parked car has just been pushed aside. */
export const working = (kind: number, f: Feel, k: Kart, i: Input, shoved: boolean) => {
  const v = speedOf(k)
  switch (kind) {
    case 0: return v > 6 && (k.off || heightAt(k.x + Math.cos(k.a) * 3, k.z - Math.sin(k.a) * 3) - heightAt(k.x, k.z) > 0.15)
    case 1: return k.hit > 1
    case 2: return k.boost > 0
    case 3: return v > 5 && k.charge < 1
    case 4: return shoved
    case 5: return i.gas > 0 && v < f.top * 0.75
    case 6: return Math.abs(i.steer) > 8 && v > f.bend && !k.drift
    default: return k.kick > 0
  }
}
