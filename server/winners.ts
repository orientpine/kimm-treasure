import { join } from 'node:path'
import { stopName } from '../shared/campus'
import { course, KINDS } from '../shared/rules'
import { readTrace, Run } from '../shared/run'
import { desk } from './desk'
import { Hunt } from './hunt'
import { readSpots } from './spots'
import { Store } from './store'

const data = process.env.DATA_DIR ?? join(process.env.HOME!, '.local/share/kimm-treasure/data'), store = new Store(join(data, 'game.sqlite'))
/** Runs the footprints again and tells what happened when, for a person deciding whether someone really ran this. */
const look = (id: string) => {
  const t = store.ticket(id), trace = store.trace(id)
  if (!t || !trace) return console.log('그 판의 발자취가 없어요.')
  const spots = readSpots(join(data, 'spots.json')), game = spots && new Hunt(spots)
  if (!game || t.map !== game.key) return console.log('이 폴더의 지도가 그 판을 뛴 지도와 달라서 다시 돌려 볼 수 없어요. 서버와 같은 판을 받은 뒤 해 주세요.')
  const r = new Run(t.mode, t.mode === 'hunt' ? game.items(t.run, t.seed) : []), at = (ms: number) => `${(ms / 1000).toFixed(1).padStart(6)}초`
  let metres = 0, still = 0
  for (const [ms, x, z] of readTrace(trace, r.stops[0])) {
    const d = Math.hypot(x - r.x, z - r.z), wait = ms - r.t
    metres += d
    if (d < 0.05) still += wait
    for (const e of r.step(ms, x, z)) {
      if (e.t === 'got') console.log(at(ms), KINDS[e.item.kind].name, `(${x.toFixed(0)}, ${z.toFixed(0)})`)
      if (e.t === 'pass') console.log(at(e.ms), `${stopName(course(t.mode)!.stops[e.i])} 통과`)
    }
    if (r.done) break
  }
  console.log(`${t.mode}: ${at(r.ms).trim()}, ${metres.toFixed(0)}m, 멈춰 있던 시간 ${at(still).trim()}, 출발 신호 ${t.goAt === null || t.heardAt === null ? '없음' : `출발 ${at(t.heardAt - t.goAt).trim()} 뒤 도착`}`)
}
desk(store, 'bun server/winners.ts', look, h => (h.mode === 'hunt' ? `${h.score}점` : `${(h.ms / 1000).toFixed(2)}초`), 1)
