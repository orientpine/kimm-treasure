import { join } from 'node:path'
import { DEADLINE } from '../shared/rules'
import { Store } from './store'

const store = new Store(join(process.env.DATA_DIR ?? join(process.env.HOME!, '.local/share/kimm-treasure/data'), 'game.sqlite'))
const [word, run] = process.argv.slice(2), clock = (ms: number) => new Date(ms).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })
if ((word === '넣기' || word === '빼기') && run) console.log(store.decide(run, word === '넣기') ? `${word} 끝났어요.` : '기다리는 판 가운데 그 번호가 없어요.')
else if (word) console.log(store.owner(word) ? `확인 코드 주인: ${store.owner(word)}` : '없는 확인 코드예요.')
console.table(store.winners())
const deadline = Number(process.env.DEADLINE_MS ?? DEADLINE), after = (at: number) => `${Math.round((at - deadline) / 1000)}초`
const held = store.held().map(h => ({ 판: h.run, 닉네임: h.nick, 종목: h.mode, 기록: h.mode === 'hunt' ? `${h.score}점` : `${(h.ms / 1000).toFixed(2)}초`, '표 받은 때': clock(h.issuedAt), 도착: clock(h.cameAt), '마감 뒤 도착': after(h.cameAt), '신호로 본 골인': h.goAt === null ? '신호 없음' : `마감 ${after(h.goAt + h.ms)} 뒤` }))
if (held.length) { console.log('확인 필요 (bun server/winners.ts 넣기|빼기 <판>)'); console.table(held) }
