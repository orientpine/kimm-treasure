import { afterAll, expect, test } from 'bun:test'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FEEL, spawn, step, type Input } from '../shared/kart'
import { pilot } from '../shared/pilot'
import { GRACE_MS, type Welcome } from '../shared/rules'
import { msOf, RULES, writeTape } from '../shared/tape'
import { tracks } from '../shared/tracks'
import { Game } from '../server/game'
import { Laps } from '../server/laps'
import { Store } from '../server/store'

const data = mkdtempSync(join(tmpdir(), 'kart-winner-')), DEADLINE = 1e9
afterAll(() => rmSync(data, { recursive: true }))
const ask = async (...words: string[]) => new Response(Bun.spawn(['bun', join(import.meta.dir, '../server/kart-winners.ts'), ...words], { env: { ...process.env, DATA_DIR: data, DEADLINE_MS: String(Date.now() - GRACE_MS - 60_000) }, stdout: 'pipe', stderr: 'inherit' }).stdout).text()

test('the prize desk names the winner of both courses, drives the runs again and knows the code', async () => {
  let now = 1000
  const laps = new Laps(), store = new Store(join(data, 'kart.sqlite'), laps.modes, true, laps.key), game = new Game(store, laps, DEADLINE, () => now), w = game.answer({ t: 'join', nick: '일등이' }) as Welcome
  let total = 0
  for (const t of tracks) {
    const k = spawn(t, 0), tape: Input[] = []
    while (k.lap < t.laps) { const i = pilot(t, FEEL, k, { line: 1, skill: 1 }); tape.push(i); step(t, FEEL, k, i) }
    now += msOf(tape.length); total += msOf(tape.length)
    expect(game.answer({ t: 'finish', token: w.token, run: w.next.find(n => n.mode === t.id)!.run, trace: writeTape(tape) })).toMatchObject({ saved: true })
  }
  const top = await ask('1등')
  expect(top).toContain(`최종 1등: 일등이, ${(total / 1000).toFixed(2)}초`)
  for (const t of tracks) expect(top).toContain(`${t.name}: 부스터`)
  expect(top).toMatch(/컴퓨터 운전과 같은 조작 \d+%/)
  expect(await ask(w.code)).toContain('확인 코드 주인: 일등이')
  expect(await ask('보기', 'none')).toContain('기록이 없어요')
  // after an undo the contest lies beside the trial, and that is what the desk reads
  const home = join(data, 'home'), root = join(home, '.local/share/kimm-kart-test')
  mkdirSync(join(root, 'data'), { recursive: true }); mkdirSync(join(root, 'contest'))
  const from = () => new Response(Bun.spawn(['bun', join(import.meta.dir, '../server/kart-winners.ts'), '1등'], { env: { ...process.env, HOME: home, DATA_DIR: undefined, DEADLINE_MS: String(Date.now() - GRACE_MS - 60_000) }, stdout: 'pipe', stderr: 'inherit' }).stdout).text()
  expect(await from()).toContain('시험 기록')
  for (const end of ['', '-wal', '-shm']) cpSync(join(data, `kart.sqlite${end}`), join(root, `contest/kart.sqlite${end}`)); writeFileSync(join(root, 'contest/contest'), RULES)
  const undone = await from()
  expect(undone).toContain('따로 둔 대회 기록')
  expect(undone).toContain('최종 1등: 일등이')
})
