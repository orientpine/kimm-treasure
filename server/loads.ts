import { appendFileSync, existsSync, statSync } from 'node:fs'
import type { Load } from '../shared/rules'

const NAMES = ['wide', 'tall', 'dpr', 'ratio', 'level', 'hz', 'idle', 'half', 'frames', 'ms', 'work', 'calls', 'triangles', 'textures', 'shapes'] as const
const MOST = 4_000_000
const list = (v: unknown, most: number) => (Array.isArray(v) ? v.slice(0, most) : [])
const number = (v: unknown) => (Number.isFinite(v) ? Number(v) : 0)

/** Only the numbers that are asked for get through, whatever else was sent along. */
export const cleanLoad = (raw: unknown): Load => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    ...(Object.fromEntries(NAMES.map(n => [n, number(r[n])])) as Record<(typeof NAMES)[number], number>),
    bins: list(r.bins, 8).map(number),
    late: list(r.late, 40).map(h => { const o = (h && typeof h === 'object' ? h : {}) as Record<string, unknown>; return { ms: number(o.ms), work: number(o.work), x: number(o.x), z: number(o.z), tick: number(o.tick), what: typeof o.what === 'string' && /^[a-z+]{0,60}$/.test(o.what) ? o.what : '' } }),
  }
}
/** One line each. When the file is full no more are kept. */
export const keepLine = (file: string, more: object) => { if (!existsSync(file) || statSync(file).size < MOST) appendFileSync(file, `${JSON.stringify({ at: Date.now(), ...more })}\n`) }
export const keepLoad = (file: string, raw: unknown) => keepLine(file, cleanLoad(raw))
