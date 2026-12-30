import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { campus, doorOf } from '../shared/campus'
import { GRACE_MS, SPEED, type Welcome } from '../shared/rules'
import { record, Run, Trace } from '../shared/run'
import { Game } from '../server/game'
import { Hunt } from '../server/hunt'
import { loadSpots } from '../server/spots'
import { Store } from '../server/store'
import { route } from '../tools/route'

const data = mkdtempSync(join(tmpdir(), 'winner-')), DEADLINE = 1_000_000
afterAll(() => rmSync(data, { recursive: true }))

const trace = (() => {
  const { stops } = campus.courses[0], from = doorOf(stops[0]), out = new Trace(from), run = new Run('c1')
  let [x, z] = from, t = 0
  for (const [tx, tz] of stops.slice(1).flatMap((s, i) => route(doorOf(stops[i]), doorOf(s)))) while (!run.done && Math.hypot(tx - x, tz - z) > 0.02) {
    const d = Math.hypot(tx - x, tz - z), s = Math.min(1, (SPEED * 0.1) / d)
    x += (tx - x) * s; z += (tz - z) * s
    record(run, out, t += 100, x, z)
  }
  return { text: out.text, t }
})()
/** What the person handing over the prize reads, when the contest ended this long ago. */
const ask = async (endedAgo: number) => {
  const p = Bun.spawn(['bun', join(import.meta.dir, '../server/winners.ts'), '1등'], { env: { ...process.env, DATA_DIR: data, DEADLINE_MS: String(Date.now() - endedAgo) }, stdout: 'pipe', stderr: 'inherit' })
  return new Response(p.stdout).text()
}

test('the winner is called final only after the grace period and once nothing is waiting', async () => {
  let now = 1000
  const store = new Store(join(data, 'game.sqlite')), game = new Game(store, new Hunt(loadSpots(join(data, 'spots.json'))), DEADLINE, () => now)
  const [first, late] = ['일등이', '늦둥이'].map(nick => { const w = game.answer({ t: 'join', nick }) as Welcome; return { token: w.token, run: w.next.find(t => t.mode === 'c1')!.run } })
  now += trace.t
  game.answer({ t: 'finish', ...first, trace: trace.text })
  now = DEADLINE + 5000
  game.answer({ t: 'finish', ...late, trace: trace.text })
  expect(await ask(GRACE_MS - 60_000)).toMatch(/확정 전[\s\S]*지금 1등: 일등이/)
  const waiting = await ask(GRACE_MS + 60_000)
  expect(waiting).toMatch(/확인할 판이 1개[\s\S]*지금 1등: 일등이/)
  expect(waiting).not.toContain('최종')
  store.decide(late.run, true)
  // only the first wins something here, however many there are
  expect(await ask(GRACE_MS + 60_000)).not.toMatch(/2등/)
  store.decide(late.run, false)
  const final = await ask(GRACE_MS + 60_000)
  expect(final).toContain('최종 1등: 일등이')
  expect(final).toContain(first.run)
  expect(final).toMatch(/S6동 통과/)
})
