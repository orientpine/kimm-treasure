import { Database } from 'bun:sqlite'
import { createHash, randomBytes } from 'node:crypto'
import { campus } from '../shared/campus'
import type { Boards, Row } from '../shared/rules'

const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const codeOf = (token: string) => [...createHash('sha256').update(`prize:${token}`).digest().subarray(0, 8)].map(b => CODE[b % CODE.length]).join('')
const MODES = ['hunt', ...campus.courses.map(c => c.id)]

/** A start signal is dated by its arrival, so a run may seem to end a little before it could have. */
const EARLY_MS = 3000
/** Per mode, far more than a phone can hold unsent, so an honest late run always finds its ticket. */
const OPEN_TICKETS = 60
/** Enough that the run which moves up after a rejection can still be checked, several times over. */
const KEPT_TRACES = 5
const better = (mode: string) => (mode === 'hunt' ? "result->>'score' DESC" : "result->>'ms' ASC")

export type Kept = { run: string; trace: () => string }
export type Ticket = { run: string; pid: string; mode: string; issuedAt: number; goAt: number | null; heardAt: number | null; seed: number; map: string | null; result: string | null }

export class Store {
  private db: Database
  private changes = 0
  private known = new Map<string, { as: string; rows: (Row & { pid: string; run: string | null })[] }>()
  /** key: when given, only runs driven under these exact rules count; older ones stay in the file but off the boards. */
  constructor(path: string, private modes = MODES, private key = '') {
    this.db = new Database(path, { create: true })
    this.db.exec(`PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
      CREATE TABLE IF NOT EXISTS players(pid TEXT PRIMARY KEY, nick TEXT NOT NULL, flat TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, pid TEXT NOT NULL, mode TEXT NOT NULL, ms INTEGER NOT NULL, score INTEGER NOT NULL, at INTEGER NOT NULL, late INTEGER);
      CREATE TABLE IF NOT EXISTS tickets(run TEXT PRIMARY KEY, pid TEXT NOT NULL, mode TEXT NOT NULL, issued_at INTEGER NOT NULL, go_at INTEGER, seed INTEGER NOT NULL, result TEXT);
      CREATE TABLE IF NOT EXISTS devices(hash TEXT PRIMARY KEY, pid TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS runs_mode ON runs(mode, pid);
      CREATE INDEX IF NOT EXISTS tickets_owner ON tickets(pid, mode);`)
    const has = new Set(this.db.query<{ name: string }, []>('SELECT name FROM pragma_table_info(\'tickets\')').all().map(c => c.name))
    if (!has.has('trace')) this.db.exec('ALTER TABLE tickets ADD COLUMN trace TEXT; ALTER TABLE tickets ADD COLUMN came_at INTEGER')
    if (!has.has('map')) this.db.exec('ALTER TABLE tickets ADD COLUMN map TEXT')
    if (!has.has('heard_at')) this.db.exec('ALTER TABLE tickets ADD COLUMN heard_at INTEGER')
    if (!this.db.query("SELECT 1 FROM pragma_table_info('runs') WHERE name='ticket'").get()) this.db.exec('ALTER TABLE runs ADD COLUMN ticket TEXT')
    // without these every answer walks through all tickets, stored traces included; they change no answer, and a server from before them opens the file as well
    this.db.exec(`CREATE INDEX IF NOT EXISTS tickets_rules ON tickets(map, run);
      CREATE INDEX IF NOT EXISTS tickets_held ON tickets(map, came_at) WHERE result->>'held' = 1;
      CREATE INDEX IF NOT EXISTS tickets_traced ON tickets(mode, map, result->>'ms') WHERE trace IS NOT NULL;`)
  }

  /** A device makes its own secret token before it first asks, so asking again after a lost answer finds the same player. The token and the prize code derived from it are stored only as hashes. Returns null when someone else holds the nickname. */
  enter(nick: string, token: string, at: number) {
    const flat = nick.toLowerCase().replaceAll(' ', '')
    const holder = this.db.query<{ pid: string }, [string]>('SELECT pid FROM players WHERE flat=?').get(flat)
    const own = token ? this.who(token) : null, mine = own ? { pid: own } : null
    if (holder && holder.pid !== mine?.pid) return null
    if (mine) {
      if (this.nickOf(token) !== nick) this.changes++
      this.db.query('UPDATE players SET nick=?, flat=? WHERE pid=?').run(nick, flat, mine.pid)
      return { pid: mine.pid, token, code: mine.pid === hash(token) ? codeOf(token) : '' }
    }
    const fresh = /^[\w-]{24}$/.test(token) ? token : randomBytes(18).toString('base64url')
    this.db.query('INSERT INTO players VALUES(?,?,?,?,?)').run(hash(fresh), nick, flat, hash(codeOf(fresh)), at)
    return { pid: hash(fresh), token: fresh, code: codeOf(fresh) }
  }

  /** The player a device belongs to: the one it made, or the one it was linked to by code. */
  who(token: string) { const h = hash(token); return this.db.query<{ pid: string }, [string, string]>('SELECT pid FROM devices WHERE hash=? UNION ALL SELECT pid FROM players WHERE pid=? LIMIT 1').get(h, h)?.pid ?? null }

  nickOf(token: string) { return this.db.query<{ nick: string }, [string]>('SELECT nick FROM players WHERE pid=?').get(this.who(token) ?? '')?.nick ?? null }

  /** Lets another browser go on as the player who has this prize code. Null when nobody has it. */
  link(code: string, token: string) {
    const p = this.db.query<{ pid: string; nick: string }, [string]>('SELECT pid, nick FROM players WHERE code_hash=?').get(hash(code.replace(/\s/g, '').toUpperCase()))
    if (!p) return null
    this.db.query('INSERT INTO devices VALUES(?,?) ON CONFLICT(hash) DO UPDATE SET pid=excluded.pid').run(hash(token), p.pid)
    return p
  }

  /** Writes everything into one new file. */
  copy(path: string) { this.db.query('VACUUM INTO ?').run(path) }

  open(run: string, pid: string, mode: string, issuedAt: number, seed: number, map: string) {
    this.db.query('INSERT INTO tickets(run,pid,mode,issued_at,seed,map) VALUES(?,?,?,?,?,?)').run(run, pid, mode, issuedAt, seed, map)
    this.db.query('DELETE FROM tickets WHERE run IN (SELECT run FROM tickets WHERE pid=? AND mode=? AND result IS NULL ORDER BY issued_at DESC, rowid DESC LIMIT -1 OFFSET ?)').run(pid, mode, OPEN_TICKETS)
  }

  ticket(run: string) { return this.db.query<Ticket, [string]>('SELECT run, pid, mode, issued_at issuedAt, go_at goAt, heard_at heardAt, seed, map, result FROM tickets WHERE run=?').get(run) }

  /** The first start signal counts; it is what proves how long the run really took. */
  go(run: string, at: number, heardAt: number) { this.db.query('UPDATE tickets SET go_at=max(?, issued_at), heard_at=? WHERE run=? AND go_at IS NULL AND result IS NULL').run(at, heardAt, run) }

  /** late is how long after its own finish the run arrived, or null when its start signal never came through. */
  close(t: Ticket, ms: number, score: number, at: number, late: number | null, saved: boolean, result: string, trace: string) {
    this.changes++
    this.db.transaction(() => {
      this.db.query('UPDATE tickets SET result=?, trace=?, came_at=? WHERE run=?').run(result, trace, at, t.run)
      if (saved) this.db.query('INSERT INTO runs(pid,mode,ms,score,at,late,ticket) VALUES(?,?,?,?,?,?,?)').run(t.pid, t.mode, ms, score, at, late, t.run)
      this.trim(t.pid, t.mode)
    })()
  }

  /** Footprints are kept only for what a person may have to check: each player's few best runs and the runs still waiting. */
  private trim(pid: string, mode: string) {
    const same = this.key ? ` AND map='${this.key}'` : ''
    // of the runs that look like someone else's only the best few wait, or one player could fill the file with them
    this.db.query(`UPDATE tickets SET trace=NULL, result=json_set(result, '$.held', json('false')) WHERE pid=?1 AND mode=?2 AND result->>'held' = 1 AND result->>'alike' IS NOT NULL${same}
      AND run NOT IN (SELECT run FROM tickets WHERE pid=?1 AND mode=?2 AND result->>'held' = 1 AND result->>'alike' IS NOT NULL${same} ORDER BY ${better(mode)}, came_at ASC LIMIT ${KEPT_TRACES})`).run(pid, mode)
    this.db.query(`UPDATE tickets SET trace=NULL WHERE pid=?1 AND mode=?2 AND trace IS NOT NULL AND result->>'held' = 0 AND coalesce(result->>'out', 0) = 0
      AND run NOT IN (SELECT run FROM tickets WHERE pid=?1 AND mode=?2 AND result->>'saved' = 1 ${this.key ? `AND map='${this.key}'` : ''} ORDER BY ${better(mode)}, came_at ASC LIMIT ${KEPT_TRACES})`).run(pid, mode)
  }

  trace(run: string) { return this.db.query<{ trace: string | null }, [string]>('SELECT trace FROM tickets WHERE run=?').get(run)?.trace ?? null }

  traces(pid: string) { return this.db.query<{ run: string }, [string]>('SELECT run FROM tickets WHERE pid=? AND trace IS NOT NULL ORDER BY came_at').all(pid).map(r => r.run) }

  /** Runs waiting for a person to decide: those that came after the deadline without clear proof of when they started, and those as good as the same as someone else's. */
  held() {
    return this.db.query<{ run: string; nick: string; mode: string; ms: number; score: number; issuedAt: number; goAt: number | null; cameAt: number; alike: string | null; whose: string | null }, []>(`SELECT run, nick, mode, result->>'alike' alike, (SELECT p.nick FROM tickets o JOIN players p USING(pid) WHERE o.run=tickets.result->>'alike') whose, result->>'ms' ms, result->>'score' score, issued_at issuedAt, go_at goAt, came_at cameAt
      FROM tickets JOIN players USING(pid) WHERE result->>'held' = 1 ${this.key ? `AND map='${this.key}'` : ''} ORDER BY came_at`).all()
  }

  /** Puts a held run on the board, turns down a held or ranked one, or takes a turned-down one back. False when there is no such run. */
  decide(run: string, accept: boolean) {
    this.changes++
    return this.db.transaction(() => {
      const t = this.db.query<{ pid: string; mode: string; result: string; cameAt: number; goAt: number | null }, [string]>("SELECT pid, mode, result, came_at cameAt, go_at goAt FROM tickets WHERE run=? AND result IS NOT NULL").get(run), r = JSON.parse(t?.result ?? '{}')
      if (!t || !(r.held || (accept ? r.out : r.saved))) return false
      if (r.saved) this.db.query('DELETE FROM runs WHERE ticket=?').run(run)
      this.db.query('UPDATE tickets SET result=? WHERE run=?').run(JSON.stringify({ ...r, saved: accept, held: false, out: !accept }), run)
      if (accept) this.db.query('INSERT INTO runs(pid,mode,ms,score,at,late,ticket) VALUES(?,?,?,?,?,?,?)').run(t.pid, t.mode, r.ms, r.score, t.cameAt, t.goAt === null ? null : t.cameAt - t.goAt - r.ms, run)
      this.trim(t.pid, t.mode)
      return true
    })()
  }

  best(pid: string): Record<string, number> {
    const rows = this.db.query<{ mode: string; score: number; ms: number }, [string]>('SELECT mode, max(score) score, min(ms) ms FROM runs WHERE pid=? ' + this.valid() + ' GROUP BY mode').all(pid)
    return Object.fromEntries(rows.map(r => [r.mode, r.mode === 'hunt' ? r.score : r.ms]))
  }

  private valid() { return this.key ? `AND ticket IN (SELECT run FROM tickets WHERE map='${this.key.replaceAll("'", '')}')` : '' }

  /** The board as last read, for as long as nothing in it can have changed: neither through this server nor through the operator's tool, whose writes move data_version. */
  private full(mode: string) {
    const as = `${this.changes} ${this.db.query<{ data_version: number }, []>('PRAGMA data_version').get()?.data_version}`, known = this.known.get(mode)
    if (known?.as === as) return known.rows
    const rows = this.read(mode)
    this.known.set(mode, { as, rows })
    return rows
  }

  /** Every board is best-run-per-player; equal results rank by who got there first. */
  private read(mode: string): (Row & { pid: string; run: string | null })[] {
    const order = mode === 'hunt' ? 'score DESC, at ASC' : 'ms ASC, at ASC'
    return this.db.query<Row & { pid: string; run: string | null }, [string]>(`SELECT p.nick nick, b.score score, b.ms ms, b.at at, b.pid pid, b.ticket run, (SELECT result->>'kind' FROM tickets WHERE run=b.ticket) kind FROM
      (SELECT *, row_number() OVER (PARTITION BY pid ORDER BY ${order}) n FROM runs WHERE mode=? ${this.valid()}) b JOIN players p USING(pid) WHERE n=1 ORDER BY ${order.replaceAll('score', 'b.score').replaceAll('ms ', 'b.ms ').replaceAll('at ', 'b.at ')}`).all(mode)
  }

  /** The overall board: points added up over all modes, or simply the board when there is one mode. */
  private total(): (Row & { pid: string })[] {
    if (this.modes.length === 1) return this.full(this.modes[0])
    const sum = new Map<string, Row & { pid: string }>()
    for (const mode of this.modes) for (const r of this.full(mode)) {
      const s = sum.get(r.pid) ?? { pid: r.pid, nick: r.nick, score: 0, at: 0 }
      s.score += r.score
      s.at = Math.max(s.at, r.at)
      sum.set(r.pid, s)
    }
    return [...sum.values()].sort((a, b) => b.score - a.score || a.at - b.at)
  }

  boards(): Boards {
    const strip = (rows: (Row & { pid: string })[]) => rows.slice(0, 20).map(({ nick, score, ms, at, kind }) => ({ nick, score, ...(ms === undefined ? {} : { ms }), at, ...(typeof kind === 'number' ? { kind } : {}) }))
    return Object.fromEntries([...(this.modes.length > 1 ? [['total', strip(this.total())] as const] : []), ...this.modes.map(m => [m, strip(this.full(m))])])
  }

  /** The kept runs of everyone else in this mode, fastest first. A trace is only read when asked for. Copies are left out, or whoever was copied would be stopped by the copy; one that a person has let in counts for everybody but them. */
  others(mode: string, pid: string): Kept[] { return this.db.query<{ run: string }, [string, string]>(`SELECT run FROM tickets WHERE mode=?1 AND pid<>?2 AND trace IS NOT NULL AND (result->>'alike' IS NULL OR result->>'saved' = 1 AND NOT EXISTS (SELECT 1 FROM tickets o WHERE o.run=tickets.result->>'alike' AND o.pid=?2)) ${this.key ? `AND map='${this.key}'` : ''} ORDER BY result->>'ms' LIMIT 1500`).all(mode, pid).map(({ run }) => ({ run, trace: () => this.trace(run) ?? '' })) }

  /** A record to race against: the best one, or the next one above this player's own. */
  ghost(mode: string, pid: string | null, who: 'top' | 'above') {
    const all = this.full(mode), mine = all.findIndex(r => r.pid === pid), r = all[who === 'above' && mine > 0 ? mine - 1 : who === 'above' && mine < 0 ? all.length - 1 : 0], trace = r?.run ? this.trace(r.run) : null
    return r?.run && trace ? { run: r.run, nick: r.nick, ms: r.ms!, trace } : null
  }

  rank(pid: string, mode: string) { return this.full(mode).findIndex(r => r.pid === pid) + 1 }

  winners() {
    return this.total().slice(0, 5).map((r, i) => ({ place: i + 1, nick: r.nick, score: r.score, ...(this.modes.length === 1 ? { seconds: (r.ms ?? 0) / 1000 } : {}), bestRuns: this.proof(r.pid) }))
  }

  /** The runs that make up the top five totals, so a person can look at one and turn it down. */
  ranked(): { nick: string; mode: string; run: string | null; ms: number; score: number; ago: number | null }[] {
    return this.total().slice(0, 5).flatMap(p => this.modes.flatMap(mode => {
      const r = this.db.query<{ run: string | null; ms: number; score: number; ago: number | null }, [string, string]>(`SELECT ticket run, ms, score, (SELECT heard_at - go_at FROM tickets WHERE run=ticket) ago FROM runs WHERE pid=? AND mode=? ${this.valid()} ORDER BY ${mode === 'hunt' ? 'score DESC' : 'ms ASC'}, at ASC LIMIT 1`).get(p.pid, mode)
      return r ? [{ nick: p.nick, mode, ...r }] : []
    }))
  }

  /** Per mode, how the best run is backed: seconds between its finish and its arrival, or no start signal. */
  private proof(pid: string) {
    return this.modes.map(m => {
      const r = this.db.query<{ late: number | null }, [string, string]>(`SELECT late FROM runs WHERE pid=? AND mode=? ${this.valid()} ORDER BY ${m === 'hunt' ? 'score DESC' : 'ms ASC'}, at ASC LIMIT 1`).get(pid, m)
      return r ? `${m}:${r.late === null ? '출발 신호 없음' : r.late < -EARLY_MS ? `출발 신호보다 ${Math.round(-r.late / 1000)}초 빠름, 확인 필요` : `${Math.max(0, Math.round(r.late / 1000))}초`}` : ''
    }).filter(Boolean).join(' ')
  }

  /** All runs of one player that count now, best first, and then those still waiting to be looked at. */
  runsOf(nick: string) { return this.db.query<{ run: string }, [string]>(`SELECT ticket run FROM runs JOIN players USING(pid) WHERE nick=? AND ticket IS NOT NULL ${this.valid()} ORDER BY ms`).all(nick).map(r => r.run).concat(this.held().filter(h => h.nick === nick).map(h => h.run)) }

  /** Whose prize code is this? Used when handing over the prize. */
  owner(code: string) {
    return this.db.query<{ nick: string }, [string]>('SELECT nick FROM players WHERE code_hash=?').get(hash(code.replace(/\s/g, '').toUpperCase()))?.nick ?? null
  }
}
