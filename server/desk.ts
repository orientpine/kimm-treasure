import { DEADLINE, GRACE_MS } from '../shared/rules'
import type { Store } from './store'

type Made = { mode: string; ms: number; score: number }
/** What the person handing out the prize types: look at the top, look at one run, let it in or throw it out, ask who a code belongs to. */
export const desk = (store: Store, me: string, look: (run: string) => void, made: (h: Made) => string, prizes: number) => {
  const [word, run, ...rest] = process.argv.slice(2), clock = (ms: number) => new Date(ms).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })
  if (word === '보기' && run) return look(run)
  if (word === '1등') {
    const tops = store.winners().slice(0, prizes), waiting = store.held().length, now = Date.now(), end = Number(process.env.DEADLINE_MS ?? DEADLINE) + GRACE_MS
    if (now < end) console.log('아직 확정 전이에요. 1월 4일 0시 9분 뒤에 다시 돌려 주세요.')
    if (waiting) console.log(`확인할 판이 ${waiting}개 남아 있어 순위가 바뀔 수 있어요. ${me} 로 보고 넣기나 빼기를 먼저 해 주세요.`)
    if (!tops.length) console.log('기록이 없어요.')
    for (const top of tops) {
      console.log(`\n${now < end || waiting ? '지금' : '최종'} ${top.place}등: ${top.nick}, ${'seconds' in top && top.seconds ? `${top.seconds.toFixed(2)}초` : `${top.score}점`}`)
      for (const r of store.ranked().filter(r => r.nick === top.nick)) { console.log(`[${r.mode}] 판 ${r.run}`); if (r.run) look(r.run); else console.log('이 판은 발자취가 없어 다시 돌려 볼 수 없어요.') }
    }
    if (tops.length) console.log(`\n달린 자취가 이상하면: ${me} 빼기 <판> (잘못 뺐으면 넣기 <판>), 그 사람 것을 모두: ${me} 모두빼기 <닉네임>\n본인 확인: ${me} <그 사람이 말한 확인 코드>`)
    return
  }
  if (word === '모두빼기' && run) { const who = [run, ...rest].join(' '), all = store.runsOf(who); for (const r of all) store.decide(r, false); console.log(all.length ? `${who}의 판 ${all.length}개를 뺐어요. 되돌리려면 하나씩 넣기: ${all.join(' ')}` : '그 닉네임으로 순위에 있는 판이 없어요.') }
  else if ((word === '넣기' || word === '빼기') && run) console.log(store.decide(run, word === '넣기') ? `${word} 끝났어요.` : '그 번호로 할 수 있는 판이 없어요.')
  else if (word) console.log(store.owner([word, run].filter(Boolean).join('')) ? `확인 코드 주인: ${store.owner([word, run].filter(Boolean).join(''))}` : '없는 확인 코드예요.')
  console.table(store.winners())
  console.log(`상위 5명의 판 (달린 자취: ${me} 보기 <판>, 의심스러우면: 빼기 <판>)`)
  console.table(store.ranked().map(r => ({ 닉네임: r.nick, 종목: r.mode, 기록: made(r), '출발 신호': r.ago === null ? '없음' : `출발 ${Math.round(r.ago / 1000)}초 뒤`, 판: r.run })))
  const deadline = Number(process.env.DEADLINE_MS ?? DEADLINE), after = (at: number) => `${Math.round((at - deadline) / 1000)}초`
  const held = store.held().map(h => ({ 판: h.run, 닉네임: h.nick, 까닭: [h.alike ? `${h.whose ?? '지워진 사람'}의 판과 거의 같음 (${h.alike})` : '', h.cameAt > deadline ? '늦게 도착' : ''].filter(Boolean).join(', ') || '늦게 도착', 종목: h.mode, 기록: made(h), '표 받은 때': clock(h.issuedAt), 도착: clock(h.cameAt), '마감 뒤 도착': after(h.cameAt), '신호로 본 골인': h.goAt === null ? '신호 없음' : `마감 ${after(h.goAt + h.ms)} 뒤` }))
  if (held.length) { console.log(`확인 필요 (${me} 넣기|빼기 <판>)`); console.table(held) }
}
