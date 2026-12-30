import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawn, speedOf, step, TICK } from '../shared/kart'
import { feelOf, MACHINES } from '../shared/machines'
import { pilot } from '../shared/pilot'
import { readRun, RULES } from '../shared/tape'
import { COURSE, STOPS } from '../shared/course'
import { Ways } from '../shared/way'
import { desk } from './desk'
import { Laps } from './laps'
import { Store } from './store'

// contest records carry a file named contest; after an undo they lie beside the trial's
const root = join(process.env.HOME!, '.local/share/kimm-kart-test'), contest = ['data', 'contest'].map(d => join(root, d)).find(d => existsSync(join(d, 'contest')))
const data = process.env.DATA_DIR ?? contest ?? join(root, 'data'), installed = join(data, '../rules')
if (!process.env.DATA_DIR) console.log(!contest ? '아직 열지 않아 시험 기록을 보여 줘요. 상품 확인에 쓰면 안 돼요.' : contest.endsWith('data') ? '대회 기록이에요.' : '되돌린 상태라 따로 둔 대회 기록을 보여 줘요.')
if (existsSync(installed) && readFileSync(installed, 'utf8').trim() !== RULES) { console.log('이 폴더의 규칙이 지금 도는 서버와 달라 순위를 볼 수 없어요. 서버에 올린 판을 받은 뒤 다시 해 주세요.'); process.exit(1) }
const store = new Store(join(data, 'kart.sqlite'), new Laps().modes, RULES)
/** Drives the run again and tells how it was driven. A program tends to press at a regular beat, or to steer in ways a thumb cannot. */
const look = (id: string) => {
  const t = store.ticket(id), trace = store.trace(id), run = trace ? readRun(trace, 60 * 600) : null
  if (!t || !run) return console.log('그 판의 기록이 없어요.')
  if (t.map !== RULES) return console.log('이 폴더의 규칙이 그 판을 달린 규칙과 달라서 다시 달려 볼 수 없어요. 서버와 같은 판을 받은 뒤 해 주세요.')
  const { tape } = run, f = feelOf(run.kind), ways = new Ways(2, 1 / f.grass, f.ram), k = spawn(), at = (n: number) => `${(n * TICK).toFixed(2).padStart(7)}초`
  let lap = 0, hits = 0, drift = 0, top = 0, changes = 0, jumps = 0, boosts = 0, alike = 0, turning = 0, lit = 0
  tape.forEach((i, n) => {
    const p0 = pilot(ways, f, k)
    if (p0.steer || i.steer) { turning++; if (Math.abs(p0.steer - i.steer) <= 1 && p0.drift === i.drift) alike++ }
    const p = tape[n - 1]
    if (i.fire && !p?.fire && k.stock > 0 && p0.fire) lit++
    step(f, k, i)
    if (k.lap > lap) { lap = k.lap; console.log(at(n + 1), `${STOPS[lap - 1].name} 지남`) }
    if (k.hit > 3) hits++
    if (k.spark === 3) boosts++
    if (k.drift) drift++
    top = Math.max(top, speedOf(k))
    if (p && (p.steer !== i.steer || p.drift !== i.drift || p.fire !== i.fire || p.gas !== i.gas)) { changes++; if (Math.abs(p.steer - i.steer) > 20) jumps++ }
  })
  console.log(`${COURSE.name}, ${MACHINES[run.kind].name}: 부스터 ${boosts}번(그중 컴퓨터 운전이 켰을 바로 그 순간 ${lit}번), 미끄러진 시간 ${at(drift).trim()}, 벽에 닿음 ${hits}번, 최고 ${(top * 3.6).toFixed(0)}km/h, 손놀림 초당 ${(changes / tape.length / TICK).toFixed(1)}번(한 번에 끝에서 끝까지 ${jumps}번), 게임 속 컴퓨터 운전과 같은 조작 ${((alike / Math.max(1, turning)) * 100).toFixed(0)}%, 출발 신호 ${t.goAt === null || t.heardAt === null ? '없음' : `출발 ${((t.heardAt - t.goAt) / 1000).toFixed(1)}초 뒤 도착`}`)
}
desk(store, 'bun server/kart-winners.ts', look, h => `${(h.ms / 1000).toFixed(2)}초`, 3)
