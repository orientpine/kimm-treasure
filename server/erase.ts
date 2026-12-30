import { Database } from 'bun:sqlite'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** Every place a nickname can lie in: each game's records, what an undo or an opening put aside, and the copies made at the deadline. */
const HOMES = ['kimm-kart-test', 'kimm-duel-test', 'kimm-treasure']
const files = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.sqlite') ? [join(dir, e.name)] : [])) : [])
const flat = (nick: string) => nick.toLowerCase().replaceAll(' ', '')
const TABLES = ['runs', 'tickets', 'devices', 'players']

type Found = { file: string; people: { pid: string; nick: string }[]; runs: number }
const search = (file: string, nick: string | null): Found => {
  const db = new Database(file, { readwrite: true })
  try {
    if (!db.query("SELECT 1 FROM sqlite_master WHERE name='players'").get()) return { file, people: [], runs: 0 }
    const people = nick === null ? db.query<{ pid: string; nick: string }, []>('SELECT pid, nick FROM players').all() : db.query<{ pid: string; nick: string }, [string]>('SELECT pid, nick FROM players WHERE flat=?').all(flat(nick))
    return { file, people, runs: people.reduce((n, p) => n + db.query<{ n: number }, [string]>('SELECT count(*) n FROM tickets WHERE pid=? AND result IS NOT NULL').get(p.pid)!.n, 0) }
  } finally { db.close() }
}
/** Takes people out of one file for good, also from the pages the file no longer uses and from its journal. Works while the server runs. */
const erase = ({ file, people }: Found, everybody: boolean) => {
  const db = new Database(file, { readwrite: true })
  try {
    db.exec('PRAGMA busy_timeout=10000; PRAGMA secure_delete=ON')
    const has = TABLES.filter(t => db.query('SELECT 1 FROM sqlite_master WHERE name=?').get(t))
    db.transaction(() => { for (const t of has) if (everybody) db.exec(`DELETE FROM ${t}`); else for (const p of people) db.query(`DELETE FROM ${t} WHERE pid=?`).run(p.pid) }).immediate()
    db.exec('VACUUM')
    const left = db.query<{ busy: number }, []>('PRAGMA wal_checkpoint(TRUNCATE)').get()
    if (left?.busy) throw new Error('기록 파일이 바빠서 임시 파일을 비우지 못했어요. 같은 명령을 한 번 더 돌려 주세요.')
  } finally { db.close() }
}
/** What of these people can still be read in the raw bytes of a file and of what lies beside it. */
const traces = async ({ file, people }: Found) => {
  const bytes = await Promise.all([file, `${file}-wal`, `${file}-journal`].filter(existsSync).map(f => Bun.file(f).bytes()))
  // a short plain name can stand in any bytes by chance, the number a player goes by cannot
  return people.flatMap(p => [p.pid, ...(/[^\x00-\x7f]/.test(p.nick) ? [p.nick] : [])]).filter(w => bytes.some(b => Buffer.from(b.buffer, b.byteOffset, b.byteLength).includes(w)))
}

const args = process.argv.slice(2), sure = args.includes('--진짜'), [word, ...rest] = args.filter(a => a !== '--진짜'), nick = rest.join(' ')
const root = process.env.STORE_DIR ?? join(process.env.HOME!, '.local/share')
if (!(word === '전부' && !nick) && !(word === '닉네임' && nick)) { console.log('쓰는 법\n  bun server/erase.ts 닉네임 <닉네임>\n  bun server/erase.ts 전부\n지울 것을 먼저 보여 주기만 해요. 맞으면 끝에 --진짜 를 붙여 한 번 더 돌려 주세요.'); process.exit(2) }
const found = HOMES.flatMap(h => files(join(root, h))).map(f => search(f, word === '전부' ? null : nick)), hit = found.filter(f => f.people.length)
if (!hit.length) { console.log(word === '전부' ? '남은 사람이 없어요.' : '그 닉네임은 어디에도 없어요.'); process.exit(0) }
console.table(hit.map(f => ({ 파일: f.file.slice(root.length + 1), 사람: f.people.length, 끝난판: f.runs })))
if (!sure) { console.log('아직 아무것도 안 지웠어요. 지우면 되돌릴 수 없어요. 맞으면 끝에 --진짜 를 붙여 한 번 더 돌려 주세요.'); process.exit(0) }
let failed = false
for (const f of hit) {
  try {
    erase(f, word === '전부')
    const left = await traces(f)
    if (left.length) throw new Error(`파일 안에 ${left.length}가지 자취가 남아 있어요.`)
    console.log(`지움: ${f.file.slice(root.length + 1)}`)
  } catch (e) { failed = true; console.log(`못 지움: ${f.file.slice(root.length + 1)} (${(e as Error).message})`) }
}
console.log(failed ? '다 지우지 못했어요. 위에 적힌 파일을 봐 주세요.' : '모두 지웠어요. 되돌릴 수 없어요.')
process.exit(failed ? 1 : 0)
