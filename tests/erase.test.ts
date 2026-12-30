import { Database } from 'bun:sqlite'
import { afterAll, expect, test } from 'bun:test'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Answer } from '../shared/rules'
import { STOPS } from '../shared/course'
import { spawn, step, type Input } from '../shared/kart'
import { feelOf } from '../shared/machines'
import { pilot } from '../shared/pilot'
import { writeRun } from '../shared/tape'
import { Ways } from '../shared/way'
import { Game } from '../server/game'
import { Laps } from '../server/laps'
import { Store } from '../server/store'

const root = mkdtempSync(join(tmpdir(), 'erase-')), data = join(root, 'kimm-kart-test/data'), aside = join(root, 'kimm-kart-test/backup/open-1'), old = join(root, 'kimm-treasure/data')
for (const d of [data, aside, old]) mkdirSync(d, { recursive: true })
afterAll(() => rmSync(root, { recursive: true }))
const erase = async (...say: string[]) => { const p = Bun.spawn(['bun', join(import.meta.dir, '../server/erase.ts'), ...say], { env: { ...process.env, STORE_DIR: root }, stdout: 'pipe', stderr: 'inherit' }); const text = await new Response(p.stdout).text(); return { text, code: await p.exited } }
/** Everything any file of any game holds, journals included. */
const raw = () => { const all = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? all(join(d, e.name)) : /sqlite(-wal|-journal)?$/.test(e.name) ? [join(d, e.name)] : [])); return Buffer.concat(all(root).map(f => readFileSync(f))) }

const lap = (() => {
  const out: Input[][] = []
  for (const late of [0, 1, 2]) { const f = feelOf(1), ways = new Ways(2, 1 / f.grass, f.ram), k = spawn(), tape: Input[] = []; while (k.lap < STOPS.length && tape.length < 12_000) { const p = pilot(ways, f, k), i = tape.length % 40 === late * 9 ? { ...p, steer: Math.max(-15, Math.min(15, p.steer + late * 2)) } : p; tape.push(i); step(f, k, i) } out.push(tape) }
  return out.map(tape => ({ trace: writeRun({ kind: 1, tape }), ms: (tape.length * 1000) / 60 }))
})()

test('an erased player is gone from every file and answer while the server runs, the others stay, and nothing brings the name back', async () => {
  let now = 1_000_000
  const laps = new Laps(), store = new Store(join(data, 'kart.sqlite'), laps.modes, laps.key), game = new Game(store, laps, 1e12, () => now), mode = laps.modes[0]
  const people = ['지울사람', '남을사람', '또다른이'].map((nick, i) => {
    const w = game.answer({ t: 'join', nick, token: String(i).repeat(24) }) as Extract<Answer, { t: 'welcome' }>, { run } = w.next[0]
    game.answer({ t: 'go', run, ago: 0 }); now += lap[i].ms + 500
    expect(game.answer({ t: 'finish', token: w.token, run, trace: lap[i].trace })).toMatchObject({ t: 'result', saved: true })
    return { ...w, run }
  }), [gone] = people
  // linked to a second browser, and copied aside twice as an opening and the deadline do
  const second = 'z'.repeat(24)
  expect(game.answer({ t: 'link', code: gone.code, token: second })).toMatchObject({ t: 'welcome', nick: '지울사람' })
  new Database(join(data, 'kart.sqlite')).exec(`VACUUM INTO '${join(data, 'deadline-1.sqlite')}'`)
  copyFileSync(join(data, 'deadline-1.sqlite'), join(aside, 'kart.sqlite')); copyFileSync(join(data, 'deadline-1.sqlite'), join(old, 'game.sqlite'))
  // what is written down about rooms belongs to nobody in particular, and goes only with everything
  writeFileSync(join(data, 'rooms.jsonl'), '{}\n')
  writeFileSync(join(data, 'deadline-2.sqlite.part'), 'SQLite format 3\0 지울사람 and nothing whole')
  expect(raw().includes('지울사람')).toBe(true)

  const shown = await erase('닉네임', '지울 사람')
  expect(shown.text).toContain('아직 아무것도 안 지웠어요')
  expect(shown.text).toContain('쓰다 만 사본도 통째로 없애요: kimm-kart-test/data/deadline-2.sqlite.part\n')
  expect(store.winners().map(r => r.nick)).toContain('지울사람')
  expect(existsSync(join(data, 'deadline-2.sqlite.part'))).toBe(true)
  const done = await erase('닉네임', '지울 사람', '--진짜')
  expect(['deadline-2.sqlite.part', 'rooms.jsonl'].map(f => existsSync(join(data, f)))).toEqual([false, true])
  expect([done.code, done.text.match(/지움: /g)?.length]).toEqual([0, 4])

  const pid = new Bun.CryptoHasher('sha256').update(gone.token).digest('hex')
  for (const word of ['지울사람', pid, gone.run, lap[0].trace.slice(0, 200)]) expect(raw().includes(word)).toBe(false)
  now += 60_000
  const board = (game.answer({ t: 'boards' }) as Extract<Answer, { t: 'boards' }>).boards[mode]
  expect(board.map(r => r.nick).sort()).toEqual(['남을사람', '또다른이'])
  expect(store.owner(gone.code)).toBeNull()
  expect(game.answer({ t: 'link', code: gone.code, token: 'y'.repeat(24) })).toMatchObject({ t: 'nope' })
  expect(store.decide(gone.run, true)).toBe(false)
  expect(game.answer({ t: 'finish', token: gone.token, run: gone.run, trace: lap[0].trace })).toMatchObject({ t: 'nope' })
  // neither browser signs the name up again by merely being opened
  for (const token of [gone.token, second]) expect(game.answer({ t: 'join', nick: '지울사람', token, again: true })).toMatchObject({ t: 'nope' })
  expect(store.winners().map(r => r.nick)).not.toContain('지울사람')
  // the others go on as before
  expect(game.answer({ t: 'join', nick: '남을사람', token: people[1].token, again: true })).toMatchObject({ t: 'welcome', nick: '남을사람', code: people[1].code })

  expect((await erase('닉네임', '없는사람', '--진짜')).text).toContain('쓰는 사람은 없어요')

  // names move on after a copy was made: one player takes a new one, and the old one goes to somebody else
  const rename = (token: string, nick: string) => expect(game.answer({ t: 'join', nick, token })).toMatchObject({ t: 'welcome', nick })
  rename(people[1].token, '새이름')
  const heir = game.answer({ t: 'join', nick: '남을사람', token: 'h'.repeat(24) }) as Extract<Answer, { t: 'welcome' }>, number = (token: string) => new Bun.CryptoHasher('sha256').update(token).digest('hex')
  const wrong = await erase('닉네임', '남을사람')
  expect(wrong.text).toContain('같은 이름을 쓴 다른 번호')
  expect(wrong.text.split('지울 것')[1]).not.toContain(number(people[1].token).slice(0, 8))
  expect((await erase('닉네임', '남을사람', '--진짜')).code).toBe(0)
  // the heir is gone, whoever had the name before is not, neither here nor in the copies
  expect([raw().includes(number(heir.token)), raw().includes(number(people[1].token)), raw().includes('남을사람')]).toEqual([false, true, true])
  expect(store.winners().map(r => r.nick)).toContain('새이름')
  // and is found in the copies as well, where they still go by the old name
  const all = await erase('닉네임', '새이름', '--진짜')
  expect([all.code, all.text.match(/지움: /g)?.length]).toEqual([0, 4])
  for (const w of ['새이름', '남을사람', number(people[1].token), people[1].run]) expect(raw().includes(w)).toBe(false)
  // by number, for someone who is only in a copy any more
  expect((await erase('사람', '00000000', '--진짜')).code).toBe(1)
  expect(raw().includes(number(people[2].token))).toBe(true)
  expect((await erase('사람', number(people[2].token).slice(0, 8), '--진짜')).code).toBe(0)
  expect(raw().includes(number(people[2].token))).toBe(false)

  game.answer({ t: 'join', nick: '맨나중', token: 'l'.repeat(24) })
  expect((await erase('전부')).text).toContain('아직 아무것도 안 지웠어요')
  expect((await erase('전부', '--진짜')).code).toBe(0)
  for (const word of ['맨나중', number('l'.repeat(24))]) expect(raw().includes(word)).toBe(false)
  // with nobody left to find, a copy cut off half way still goes
  writeFileSync(join(data, 'final-1.sqlite.part'), 'half'); writeFileSync(join(data, 'rooms.jsonl'), '{}\n')
  expect((await erase('전부')).text).toMatch(/final-1\.sqlite\.part.*rooms\.jsonl/)
  expect((await erase('전부', '--진짜')).code).toBe(0)
  for (const f of ['final-1.sqlite.part', 'rooms.jsonl']) expect(existsSync(join(data, f))).toBe(false)
  expect((await erase('전부')).text).toContain('남은 사람이 없어요')
  now += 60_000
  expect((game.answer({ t: 'boards' }) as Extract<Answer, { t: 'boards' }>).boards[mode] ?? []).toEqual([])
  // whoever wants to can start afresh
  expect(game.answer({ t: 'join', nick: '지울사람', token: gone.token })).toMatchObject({ t: 'welcome', nick: '지울사람' })
}, 40_000)
