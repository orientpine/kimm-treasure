import { join } from 'node:path'
import { stopName } from '../shared/campus'
import { course, DEADLINE, GRACE_MS, KINDS } from '../shared/rules'
import { readTrace, Run } from '../shared/run'
import { Game } from './game'
import { readSpots } from './spots'
import { Store } from './store'

const data = process.env.DATA_DIR ?? join(process.env.HOME!, '.local/share/kimm-treasure/data'), store = new Store(join(data, 'game.sqlite'))
const [word, run] = process.argv.slice(2), clock = (ms: number) => new Date(ms).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })
/** Runs the footprints again and tells what happened when, for a person deciding whether someone really ran this. */
const look = (id: string) => {
  const t = store.ticket(id), trace = store.trace(id)
  if (!t || !trace) return console.log('그 판의 발자취가 없어요.')
  const spots = readSpots(join(data, 'spots.json')), game = spots && new Game(store, spots, DEADLINE)
  if (!game || t.map !== game.map) return console.log('이 폴더의 지도가 그 판을 뛴 지도와 달라서 다시 돌려 볼 수 없어요. 서버와 같은 판을 받은 뒤 해 주세요.')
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
if (word === '보기' && run) { look(run); process.exit() }
if (word === '1등') {
  const [top] = store.winners(), waiting = store.held().length, now = Date.now(), end = Number(process.env.DEADLINE_MS ?? DEADLINE) + GRACE_MS
  if (now < end) console.log('아직 확정 전이에요. 1월 4일 0시 9분 뒤에 다시 돌려 주세요.')
  if (waiting) console.log(`확인할 판이 ${waiting}개 남아 있어 1등이 바뀔 수 있어요. bun server/winners.ts 로 보고 넣기나 빼기를 먼저 해 주세요.`)
  if (!top) console.log('기록이 없어요.')
  else {
    console.log(`${now < end || waiting ? '지금' : '최종'} 1등: ${top.nick}, ${top.score}점`)
    for (const r of store.ranked().filter(r => r.nick === top.nick)) { console.log(`\n[${r.mode}] 판 ${r.run}`); if (r.run) look(r.run); else console.log('이 판은 발자취가 없어 다시 돌려 볼 수 없어요.') }
    console.log('\n달린 자취가 이상하면: bun server/winners.ts 빼기 <판>\n본인 확인: bun server/winners.ts <그 사람이 말한 확인 코드>')
  }
  process.exit()
}
if ((word === '넣기' || word === '빼기') && run) console.log(store.decide(run, word === '넣기') ? `${word} 끝났어요.` : '그 번호로 할 수 있는 판이 없어요.')
else if (word) console.log(store.owner(word) ? `확인 코드 주인: ${store.owner(word)}` : '없는 확인 코드예요.')
console.table(store.winners())
const made = (h: { mode: string; ms: number; score: number }) => (h.mode === 'hunt' ? `${h.score}점` : `${(h.ms / 1000).toFixed(2)}초`)
console.log('상위 5명의 판 (달린 자취: bun server/winners.ts 보기 <판>, 의심스러우면: 빼기 <판>)')
console.table(store.ranked().map(r => ({ 닉네임: r.nick, 종목: r.mode, 기록: made(r), '출발 신호': r.ago === null ? '없음' : `출발 ${Math.round(r.ago / 1000)}초 뒤`, 판: r.run })))
const deadline = Number(process.env.DEADLINE_MS ?? DEADLINE), after = (at: number) => `${Math.round((at - deadline) / 1000)}초`
const held = store.held().map(h => ({ 판: h.run, 닉네임: h.nick, 종목: h.mode, 기록: made(h), '표 받은 때': clock(h.issuedAt), 도착: clock(h.cameAt), '마감 뒤 도착': after(h.cameAt), '신호로 본 골인': h.goAt === null ? '신호 없음' : `마감 ${after(h.goAt + h.ms)} 뒤` }))
if (held.length) { console.log('확인 필요 (bun server/winners.ts 넣기|빼기 <판>)'); console.table(held) }
