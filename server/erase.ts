import { Database } from 'bun:sqlite'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** Every place a player can lie in: each game's records, what an undo or an opening put aside, and the copies made at the deadline. */
const HOMES = ['kimm-kart-test', 'kimm-duel-test', 'kimm-treasure'], TABLES = ['runs', 'tickets', 'devices', 'players']
const root = process.env.STORE_DIR ?? join(process.env.HOME!, '.local/share')
const files = (dir: string, end: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(dir, e.name), end) : e.name.endsWith(end) ? [join(dir, e.name)] : [])) : [])
const ALL = HOMES.flatMap(h => files(join(root, h), '.sqlite')), name = (file: string) => file.slice(root.length + 1), flat = (nick: string) => nick.toLowerCase().replaceAll(' ', '')
/** The records of the race itself. A nickname means the player who has it there today: in a copy it may since have passed to someone else, and in another game it may be anybody's. */
const live = (file: string) => name(file) === 'kimm-kart-test/data/kart.sqlite'
const reading = <T,>(file: string, use: (db: Database, has: (t: string) => boolean) => T) => { const db = new Database(file, { readwrite: true }); try { db.exec('PRAGMA busy_timeout=10000'); return use(db, t => !!db.query('SELECT 1 FROM sqlite_master WHERE name=?').get(t)) } finally { db.close() } }

type Row = { file: string; pid: string; nick: string; runs: number }
/** Everybody in every file. A player is a number that stays the same whatever they call themselves. */
const everybody = (): Row[] => ALL.flatMap(file => reading(file, (db, has) => (has('players') ? db.query<{ pid: string; nick: string; runs: number }, []>('SELECT pid, nick, (SELECT count(*) FROM tickets t WHERE t.pid=p.pid AND result IS NOT NULL) runs FROM players p').all().map(p => ({ file, ...p })) : [])))
/** Takes players out of one file for good, also from the pages the file no longer uses and from its journal. Works while the server runs. */
const erase = (file: string, pids: string[] | null) => reading(file, (db, has) => {
  db.exec('PRAGMA secure_delete=ON')
  db.transaction(() => { for (const t of TABLES.filter(has)) if (!pids) db.exec(`DELETE FROM ${t}`); else for (const p of pids) db.query(`DELETE FROM ${t} WHERE pid=?`).run(p) }).immediate()
  db.exec('VACUUM')
  if (db.query<{ busy: number }, []>('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy) throw new Error('기록 파일이 바빠서 임시 파일을 비우지 못했어요. 같은 명령을 한 번 더 돌려 주세요.')
})

const args = process.argv.slice(2), sure = args.includes('--진짜'), [word, ...rest] = args.filter(a => a !== '--진짜'), said = rest.join(' ')
if (!(word === '전부' && !said) && !((word === '닉네임' || word === '사람') && said)) { console.log('쓰는 법\n  bun server/erase.ts 닉네임 <닉네임>      지금 그 이름을 쓰는 사람\n  bun server/erase.ts 사람 <번호> [번호]   번호로 고른 사람\n  bun server/erase.ts 전부\n지울 것을 먼저 보여 주기만 해요. 맞으면 끝에 --진짜 를 붙여 한 번 더 돌려 주세요.'); process.exit(2) }
const rows = everybody(), short = (pid: string) => pid.slice(0, 8), show = (list: Row[]) => console.table(list.map(r => ({ 번호: short(r.pid), 닉네임: r.nick, 끝난판: r.runs, 파일: name(r.file) + (live(r.file) ? ' (지금 레이스)' : '') })))
let chosen: Set<string>
if (word === '전부') chosen = new Set(rows.map(r => r.pid))
else if (word === '사람') {
  const picked = rest.map(n => [n, [...new Set(rows.filter(r => n.length >= 8 && r.pid.startsWith(n)).map(r => r.pid))]] as const), wrong = picked.filter(([, p]) => p.length !== 1)
  if (wrong.length) { console.log(`그런 번호가 없거나 여럿이에요: ${wrong.map(([n]) => n).join(' ')}`); process.exit(1) }
  chosen = new Set(picked.flatMap(([, p]) => p))
} else {
  const holds = rows.filter(r => flat(r.nick) === flat(said))
  chosen = new Set(holds.filter(r => live(r.file)).map(r => r.pid))
  const others = holds.filter(r => !chosen.has(r.pid))
  if (others.length) { console.log('사본이나 다른 게임에서 같은 이름을 쓴 다른 번호예요. 다른 사람일 수 있어 이 명령으로는 안 지워요. 같은 사람이 맞으면 "사람 <번호>"로 지워 주세요.'); show(others) }
}
const hit = rows.filter(r => chosen.has(r.pid))
// a copy that was cut off half way may hold anybody and cannot be read; it is of no use to anyone
const cut = HOMES.flatMap(h => files(join(root, h), '.sqlite.part'))
// how fast phones drew and how far friends came in their rooms: no names in there, but all means all
if (word === '전부') cut.push(...HOMES.flatMap(h => files(join(root, h), '.jsonl')))
if (!hit.length && !(word === '전부' && cut.length)) { console.log(word === '전부' ? '남은 사람이 없어요.' : '지금 레이스에서 그 이름을 쓰는 사람은 없어요.'); process.exit(0) }
if (word === '전부') console.table(ALL.map(f => ({ 파일: name(f), 사람: hit.filter(r => r.file === f).length, 끝난판: hit.filter(r => r.file === f).reduce((n, r) => n + r.runs, 0) }))); else { console.log('지울 것'); show(hit) }
if (cut.length) console.log(`${word === '전부' ? '쓰다 만 사본과 폰, 방 기록도' : '쓰다 만 사본도'} 통째로 없애요: ${cut.map(name).join(', ')}`)
if (!sure) { console.log('아직 아무것도 안 지웠어요. 지우면 되돌릴 수 없어요. 맞으면 끝에 --진짜 를 붙여 한 번 더 돌려 주세요.'); process.exit(0) }

let failed = false
for (const file of cut) try { rmSync(file, { force: true }); console.log(`통째로 없앰: ${name(file)}`) } catch (e) { failed = true; console.log(`못 지움: ${name(file)} (${(e as Error).message})`) }
for (const file of ALL) {
  try {
    if (hit.some(r => r.file === file)) { erase(file, word === '전부' ? null : [...chosen]); console.log(`지움: ${name(file)}`) }
    // every file is looked through in its raw bytes, whether anybody was found in it or not; a name stays only where someone else goes by it
    const bytes = await Promise.all([file, `${file}-wal`, `${file}-journal`].filter(existsSync).map(async f => Buffer.from(await Bun.file(f).arrayBuffer())))
    const kept = new Set(rows.filter(r => r.file === file && !chosen.has(r.pid)).map(r => r.nick)), names = hit.map(r => r.nick).filter(n => /[^\x00-\x7f]/.test(n) && ![...kept].some(k => k.includes(n)))
    const left = [...chosen, ...new Set(names)].filter(w => bytes.some(b => b.includes(w)))
    if (left.length) throw new Error(`파일 안에 ${left.length}가지 자취가 남아 있어요.`)
  } catch (e) { failed = true; console.log(`못 지움: ${name(file)} (${(e as Error).message})`) }
}
console.log(failed ? '다 지우지 못했어요. 위에 적힌 파일을 봐 주세요.' : `모두 지웠어요. 파일 ${ALL.length}개를 끝까지 살폈고 남은 자취가 없어요. 되돌릴 수 없어요.`)
process.exit(failed ? 1 : 0)
