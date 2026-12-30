import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, step, type Input } from '../shared/kart'
import { feelOf, MACHINES } from '../shared/machines'
import { pilot } from '../shared/pilot'
import { GRACE_MS, type Welcome } from '../shared/rules'
import { msOf, RULES, writeRun } from '../shared/tape'
import { COURSE, STOPS } from '../shared/course'
import { Ways } from '../shared/way'
import { Game } from '../server/game'
import { Laps } from '../server/laps'
import { Store } from '../server/store'

const f = feelOf(1)

// laid out as after an undo: the contest's records beside the trial's
const home = mkdtempSync(join(tmpdir(), 'kart-winner-')), root = join(home, '.local/share/kimm-kart-test'), data = join(root, 'contest'), DEADLINE = 1e9
mkdirSync(join(root, 'data'), { recursive: true }); mkdirSync(data)
afterAll(() => rmSync(home, { recursive: true }))
const ask = async (...words: string[]) => new Response(Bun.spawn(['bun', join(import.meta.dir, '../server/kart-winners.ts'), ...words], { env: { ...process.env, DATA_DIR: data, DEADLINE_MS: String(Date.now() - GRACE_MS - 60_000) }, stdout: 'pipe', stderr: 'inherit' }).stdout).text()

test('the prize desk names the winner of the course, drives the runs again and knows the code', async () => {
  let now = 1000
  const laps = new Laps(), store = new Store(join(data, 'kart.sqlite'), laps.modes, laps.key), game = new Game(store, laps, DEADLINE, () => now), w = game.answer({ t: 'join', nick: '일등이' }) as Welcome
  const ways = new Ways(2, 1 / f.grass), k = spawn(), tape: Input[] = []
  while (k.lap < STOPS.length) { const i = pilot(ways, f, k); tape.push(i); step(f, k, i) }
  const total = msOf(tape.length)
  now += total
  expect(game.answer({ t: 'finish', token: w.token, run: w.next[0].run, trace: writeRun({ kind: 1, tape: tape }) })).toMatchObject({ saved: true })
  const top = await ask('1등')
  expect(top).toContain(`최종 1등: 일등이, ${(total / 1000).toFixed(2)}초`)
  expect(top).toContain(`${COURSE.name}, ${MACHINES[1].name}: 부스터`)
  expect(top).toMatch(/컴퓨터 운전과 같은 조작 \d+%/)
  expect(await ask(w.code)).toContain('확인 코드 주인: 일등이')
  // a run like the winner's says why it waits, and whose it is like
  const twin = game.answer({ t: 'join', nick: '닮은이' }) as Welcome
  now += total
  expect(game.answer({ t: 'finish', token: twin.token, run: twin.next[0].run, trace: writeRun({ kind: 1, tape }) })).toMatchObject({ saved: false, held: true })
  expect(await ask()).toContain(`일등이의 판과 거의 같음 (${w.next[0].run})`)
  expect(await ask('1등')).toContain('확인할 판이 1개 남아')
  // the desk's deadline is moved before it: now it is late as well, and both reasons are given
  expect(await new Response(Bun.spawn(['bun', join(import.meta.dir, '../server/kart-winners.ts')], { env: { ...process.env, DATA_DIR: data, DEADLINE_MS: '1' }, stdout: 'pipe' }).stdout).text()).toContain(`(${w.next[0].run}), 늦게 도착`)
  expect(await ask('빼기', twin.next[0].run)).toContain('빼기 끝났어요')
  // everything of one player, waiting runs too, whatever spaces the name has
  expect(await ask('모두빼기', '일등이')).toContain('판 1개를 뺐어요')
  expect(await ask('1등')).toContain('기록이 없어요')
  expect(await ask('넣기', w.next[0].run)).toContain('넣기 끝났어요')
  expect(await ask('1등')).toContain('최종 1등: 일등이')
  expect(await ask('보기', 'none')).toContain('기록이 없어요')
  // without being told where to look, it reads the contest and never passes trial records off as one
  const from = () => new Response(Bun.spawn(['bun', join(import.meta.dir, '../server/kart-winners.ts'), '1등'], { env: { ...process.env, HOME: home, DATA_DIR: undefined, DEADLINE_MS: String(Date.now() - GRACE_MS - 60_000) }, stdout: 'pipe', stderr: 'inherit' }).stdout).text()
  expect(await from()).toContain('시험 기록')
  writeFileSync(join(data, 'contest'), RULES)
  const undone = await from()
  expect(undone).toContain('따로 둔 대회 기록')
  expect(undone).toContain('최종 1등: 일등이')
}, 30_000)
