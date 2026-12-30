import { FEEL, type Feel } from './kart'

type Machine = {
  name: string; what: string; made?: number
  /** What only this one can do, in a word and in a line. */
  gift: string; tells: string
  /** The one rule that is different for it. No two machines change the same one. */
  rule: Partial<Feel>
  /** Top speed, and where that is not enough turning and pull, which make up for the gift: found by racing all of them against each other (tools/even.ts). */
  tune: Partial<Pick<Feel, 'top' | 'accel' | 'turnFast' | 'turnSlow'>>
}
/** What can be driven; made names the machines KIMM built, with the year it said so (sources: docs/machines.md). */
export const MACHINES: Machine[] = [
  { name: '자기부상열차', what: '레일 위를 떠서 달리는 도시형 열차 에코비. 인천공항에서 달렸어요', made: 2016, gift: '떠서 달리기', tells: '잔디, 흙, 오르막에서도 안 느려져요', rule: { grass: 1, climb: 0 }, tune: { top: 21, accel: 9.5, turnFast: 0.62, turnSlow: 1.6 } },
  { name: '휴머노이드', what: '두 발로 달리는 AI 로봇 카이로스에서 따왔어요', made: 2026, gift: '바로 일어서기', tells: '벽에 부딪혀도 속도를 거의 안 잃어요', rule: { bounce: 0.1 }, tune: { top: 26.4 } },
  { name: '모핑휠 휠체어', what: '턱과 계단을 만나면 바퀴가 말랑해져 감싸고 넘어요', made: 2024, gift: '바퀴 변신', tells: '부스터를 쓰면 바퀴가 변신해 더 오래 가요', rule: { boost: 2.8 }, tune: { top: 26.5 } },
  { name: '공기정화 자동차', what: '달리면서 길가 미세먼지를 빨아들여요', made: 2026, gift: '먼지로 충전', tells: '달리기만 해도 게이지가 조금씩 차요', rule: { trickle: 0.05 }, tune: { top: 25.5 } },
  { name: '굴착기', what: '무한궤도로 달리는 땅파기 대장', gift: '밀어내기', tells: '주차된 차를 밀어내고 지나가요', rule: { ram: true }, tune: { top: 26.2 } },
  { name: '트랙터', what: '큰 뒷바퀴로 묵직하게 끌어요', gift: '힘센 출발', tells: '출발할 때와 다시 달릴 때 빨리 빨라져요', rule: { accel: 30 }, tune: { top: 25.7 } },
  { name: '지게차', what: '점프할 때 포크가 번쩍 올라가요', gift: '뒷바퀴로 돌기', tells: '급하게 꺾어도 속도를 안 잃어요', rule: { bite: 0 }, tune: { top: 26.7 } },
  { name: '네 발 로봇', what: '네 다리로 뛰어다니는 로봇', gift: '박차고 뛰기', tells: '드리프트를 떼면 짧은 부스터가 더 멀리 가요', rule: { burst: [0.5, 1.5] }, tune: { top: 26.4 } },
]
/** How each of them drives, in the same order. */
export const FEELS: Feel[] = MACHINES.map(m => ({ ...FEEL, ...m.tune, ...m.rule }))
export const feelOf = (kind: number) => FEELS[kind] ?? FEEL
