import { Database } from 'bun:sqlite'
import { createHash, randomBytes } from 'node:crypto'
import { campus } from '../shared/campus'
import type { Boards, Row } from '../shared/rules'

const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const codeOf = (token: string) => [...createHash('sha256').update(`prize:${token}`).digest().subarray(0, 8)].map(b => CODE[b % CODE.length]).join('')
const MODES = ['hunt', ...campus.courses.map(c => c.id)]

export type Ticket = { run: string; pid: string; mode: string; goAt: number; seed: number; result: string | null }

export class Store {
  private db: Database
  constructor(path: string) {
    this.db = new Database(path, { create: true })
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
      CREATE TABLE IF NOT EXISTS players(pid TEXT PRIMARY KEY, nick TEXT NOT NULL, flat TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, pid TEXT NOT NULL, mode TEXT NOT NULL, ms INTEGER NOT NULL, score INTEGER NOT NULL, at INTEGER NOT NULL, late INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS tickets(run TEXT PRIMARY KEY, pid TEXT NOT NULL, mode TEXT NOT NULL, go_at INTEGER NOT NULL, seed INTEGER NOT NULL, passes TEXT NOT NULL DEFAULT '', result TEXT);
      CREATE INDEX IF NOT EXISTS runs_mode ON runs(mode, pid);`)
  }

  /** A device keeps its own secret token; the token and the prize code derived from it are stored only as hashes. Returns null when someone else holds the nickname. */
  enter(nick: string, token: string, at: number) {
    const flat = nick.toLowerCase().replaceAll(' ', '')
    const holder = this.db.query<{ pid: string }, [string]>('SELECT pid FROM players WHERE flat=?').get(flat)
    const mine = token ? this.db.query<{ pid: string }, [string]>('SELECT pid FROM players WHERE pid=?').get(hash(token)) : null
    if (holder && holder.pid !== mine?.pid) return null
    if (mine) {
      this.db.query('UPDATE players SET nick=?, flat=? WHERE pid=?').run(nick, flat, mine.pid)
      return { pid: mine.pid, token, code: codeOf(token) }
    }
    const fresh = randomBytes(18).toString('base64url')
    this.db.query('INSERT INTO players VALUES(?,?,?,?,?)').run(hash(fresh), nick, flat, hash(codeOf(fresh)), at)
    return { pid: hash(fresh), token: fresh, code: codeOf(fresh) }
  }

  who(token: string) { return this.db.query<{ pid: string }, [string]>('SELECT pid FROM players WHERE pid=?').get(hash(token))?.pid ?? null }

  open(run: string, pid: string, mode: string, goAt: number, seed: number) {
    this.db.query('INSERT INTO tickets(run,pid,mode,go_at,seed) VALUES(?,?,?,?,?)').run(run, pid, mode, goAt, seed)
  }

  ticket(run: string) { return this.db.query<Ticket, [string]>('SELECT run, pid, mode, go_at goAt, seed, result FROM tickets WHERE run=?').get(run) }

  /** When each stop was reported live; a trace that claims a different pace shows up here. */
  pass(run: string, i: number, at: number) {
    this.db.query("UPDATE tickets SET passes = passes || ? WHERE run=? AND result IS NULL AND length(passes) < 200").run(`${i}@${at};`, run)
  }

  /** late is how long after its own finish the run arrived; large values deserve a look before a prize is handed over. */
  close(t: Ticket, ms: number, score: number, at: number, late: number, saved: boolean, result: string) {
    this.db.transaction(() => {
      this.db.query('UPDATE tickets SET result=? WHERE run=?').run(result, t.run)
      if (saved) this.db.query('INSERT INTO runs(pid,mode,ms,score,at,late) VALUES(?,?,?,?,?,?)').run(t.pid, t.mode, ms, score, at, late)
    })()
  }

  best(pid: string): Record<string, number> {
    const rows = this.db.query<{ mode: string; score: number; ms: number }, [string]>('SELECT mode, max(score) score, min(ms) ms FROM runs WHERE pid=? GROUP BY mode').all(pid)
    return Object.fromEntries(rows.map(r => [r.mode, r.mode === 'hunt' ? r.score : r.ms]))
  }

  /** Every board is best-run-per-player; equal results rank by who got there first. */
  private full(mode: string): (Row & { pid: string })[] {
    const order = mode === 'hunt' ? 'score DESC, at ASC' : 'ms ASC, at ASC'
    return this.db.query<Row & { pid: string }, [string]>(`SELECT p.nick nick, b.score score, b.ms ms, b.at at, b.pid pid FROM
      (SELECT *, row_number() OVER (PARTITION BY pid ORDER BY ${order}) n FROM runs WHERE mode=?) b JOIN players p USING(pid) WHERE n=1 ORDER BY ${order.replaceAll('score', 'b.score').replaceAll('ms ', 'b.ms ').replaceAll('at ', 'b.at ')}`).all(mode)
  }

  private total(): (Row & { pid: string })[] {
    const sum = new Map<string, Row & { pid: string }>()
    for (const mode of MODES) for (const r of this.full(mode)) {
      const s = sum.get(r.pid) ?? { pid: r.pid, nick: r.nick, score: 0, at: 0 }
      s.score += r.score
      s.at = Math.max(s.at, r.at)
      sum.set(r.pid, s)
    }
    return [...sum.values()].sort((a, b) => b.score - a.score || a.at - b.at)
  }

  boards(): Boards {
    const strip = (rows: (Row & { pid: string })[]) => rows.slice(0, 20).map(({ nick, score, ms, at }) => (ms === undefined ? { nick, score, at } : { nick, score, ms, at }))
    return Object.fromEntries([['total', strip(this.total())], ...MODES.map(m => [m, strip(this.full(m))])])
  }

  rank(pid: string, mode: string) { return this.full(mode).findIndex(r => r.pid === pid) + 1 }

  winners() {
    return this.total().slice(0, 5).map((r, i) => ({ place: i + 1, nick: r.nick, score: r.score, lateRuns: this.db.query<{ n: number }, [string]>('SELECT count(*) n FROM runs WHERE pid=? AND late > 20000').get(r.pid)!.n }))
  }

  /** Whose prize code is this? Used when handing over the prize. */
  owner(code: string) {
    return this.db.query<{ nick: string }, [string]>('SELECT nick FROM players WHERE code_hash=?').get(hash(code.trim().toUpperCase()))?.nick ?? null
  }
}
