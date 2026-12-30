/** Many rooms of friends at once over real lines, from meeting to the last one home: bun tools/friends.ts <ws url> <rooms> <origin> [people in a room]. Everybody drives by computer. Prints one line of JSON: who got home, how even the news came, and how far their own machine had to be moved. */
import { feelAmong } from '../shared/arena'
import { AGAIN, packInputs, PRESS_EVERY, type Hear, type Member } from '../shared/duel'
import { Mirror } from '../shared/mirror'
import { pilot } from '../shared/pilot'
import { Ways } from '../shared/way'

const [url, rooms, origin, size = '4'] = process.argv.slice(2), SIZE = Number(size), MS = 1000 / 60
const gaps: number[] = [], moved: number[] = [], lags: number[] = [], cut: string[] = []
let home = 0, raced = 0, ended = 0, refused = 0
const one = (room: string | null, kind: number, got: (code: string) => void) => new Promise<void>(done => {
  const ws = new WebSocket(url, { headers: { origin } } as never)
  ws.binaryType = 'arraybuffer'
  let mirror: Mirror | null = null, ways: Ways | null = null, you = -1, go = 0, lag = Infinity, skew = 0, last = 0, list: Member[] = [], over = false, ready = false
  const say = (m: object) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)) }, finish = () => { if (over) return; over = true; clearInterval(turn); clearInterval(ping); lags.push(lag); const me = list.find(p => p.id === you); if (me?.raced) { raced++; if (me.place) home++ } ws.close(); done() }
  const ping = setInterval(() => say({ t: 'ping', at: performance.now() }), 400)
  const turn = setInterval(() => {
    if (!mirror || !ways) return
    const due = Math.floor((performance.now() + skew - go) / MS), f = feelAmong(kind)
    for (let n = 0; mirror.tick < due && n < 30; n++) { mirror.step(pilot(ways, f, mirror.arena.riders.find(r => r.id === you)!.k, mirror.arena.track)); if (mirror.tick % PRESS_EVERY === 0) { const r = mirror.recent(AGAIN); if (ws.readyState === 1) ws.send(packInputs(r.from, r.list)) } }
  }, MS)
  ws.onopen = () => say(room ? { t: 'enter', room, nick: `벗${kind}`, kind } : { t: 'open', nick: '첫벗', kind })
  ws.onmessage = e => {
    if (typeof e.data !== 'string') { const now = performance.now(); if (last) gaps.push(now - last); last = now; if (mirror) { mirror.told(new Uint8Array(e.data)); if (mirror.tick > 60) moved.push(mirror.moved) } return }
    const m: Hear = JSON.parse(e.data)
    if (m.t === 'pong') { const now = performance.now(), rtt = now - m.at; if (rtt < lag) { lag = rtt; skew = m.now + rtt / 2 - now } }
    else if (m.t === 'room') { list = m.list; if (you < 0) { you = m.you; got(m.code) } if (!ready && m.list.length === SIZE) { ready = true; setTimeout(() => say({ t: 'set', nick: '벗', kind, ready: true }), 900) } if (ended && !m.go && mirror) finish() }
    else if (m.t === 'plan') { mirror = new Mirror(m.plan, m.riders, you); go = m.go; const f = feelAmong(kind); ways = new Ways(2, 1 / f.grass, f.ram, mirror.arena.track) }
    else if (m.t === 'gone') for (const c of m.cars) mirror?.arena.track.laid!.gone.add(c)
    else if (m.t === 'end') { ended++; mirror = mirror }
    else { refused++; got(''); finish() }
  }
  ws.onclose = e => { if (!over) { cut.push(`${e.code} ${e.reason}`); got(''); finish() } }
})
const group = async (n: number) => { let tell!: (c: string) => void; const code = new Promise<string>(r => { tell = r }), first = one(null, n % 8, tell), c = await code; await Promise.all([first, ...(c ? Array.from({ length: SIZE - 1 }, (_, i) => one(c, (n + i * 3 + 1) % 8, () => {})) : [])]) }
await Promise.all(Array.from({ length: Number(rooms) }, async (_, n) => { await new Promise(r => setTimeout(r, n * 120)); await group(n) }))
const q = (a: number[], f: number) => { a.sort((x, y) => x - y); return a.length ? Math.round(a[Math.floor((a.length - 1) * f)] * 100) / 100 : -1 }
console.log(JSON.stringify({ people: Number(rooms) * SIZE, raced, home, refused, cut: cut.length, why: cut.slice(0, 3), lag_ms: [q(lags, 0.5), q(lags, 1)], news_ms: [q(gaps, 0.5), q(gaps, 0.95), q(gaps, 0.99), q(gaps, 1)], moved_m: [q(moved, 0.5), q(moved, 0.95), q(moved, 0.99), q(moved, 1)] }))
process.exit(0)
