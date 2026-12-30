import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_AGO_MS } from '../shared/rules'
import { Store } from '../server/store'

/**
 * The last minute of the contest, played by 100 phones that run the game's own network code against a throwaway server.
 * The road between them is a quarter second long, admits 20 connections at a time and drops one in ten, like the public tunnel on a bad day.
 * bun tools/rush.ts [seconds until the deadline]
 */
const GROUPS = {
  rush: { n: 60, want: 'saved', what: '마감 6초 안에 몰려서 골인' },
  cut: { n: 20, want: 'saved', what: '달리다 끊겨 마감 뒤 연결' },
  late_go: { n: 5, want: 'saved', what: '출발 신호만 한동안 끊김' },
  silent: { n: 10, want: 'held', what: '출발부터 마감 뒤까지 끊김' },
  over: { n: 5, want: 'none', what: '마감 뒤에 골인' },
} as const
type Group = keyof typeof GROUPS

if (Bun.isMainThread) {
  const [{ trace, ms }] = JSON.parse(await Bun.$`bun ${join(import.meta.dir, 'bot_runs.ts')}`.text()) as { trace: string; ms: number }[]
  const data = mkdtempSync(join(process.env.RUSH_DIR ?? tmpdir(), 'rush-')), deadline = Date.now() + Number(process.argv[2] ?? 60) * 1000, port = 20_000 + Math.floor(Math.random() * 20_000)
  const server = Bun.spawn(['bun', join(import.meta.dir, '../server/main.ts')], { env: { ...process.env, DATA_DIR: data, PORT: String(port), ALLOW_LOCAL: '1', DEADLINE_MS: String(deadline) }, stdout: 'ignore', stderr: 'inherit' })
  while (!(await fetch(`http://127.0.0.1:${port}/kimm-treasure/health`).then(r => r.ok, () => false))) await Bun.sleep(50)

  type Pipe = { far?: Bun.Socket<{ near: Bun.Socket<Pipe> }>; wait: Uint8Array[]; held: boolean }
  const later = (f: () => void) => setTimeout(f, 250)
  let open = 0, peak = 0, dropped = 0, crowded = 0
  const road = Bun.listen<Pipe>({
    hostname: '127.0.0.1', port: 0,
    socket: {
      open(near) {
        near.data = { wait: [], held: false }
        if (open >= 20) { crowded++; return }
        if (Math.random() < 0.1) { dropped++; near.end(); return }
        near.data.held = true
        peak = Math.max(peak, ++open)
        void Bun.connect({ hostname: '127.0.0.1', port, data: { near }, socket: { open(far) { near.data.far = far; for (const b of near.data.wait) far.write(b) }, data(far, b) { const c = new Uint8Array(b); later(() => far.data.near.write(c)) }, close(far) { later(() => far.data.near.end()) } } })
      },
      data(near, b) { const c = new Uint8Array(b); later(() => { if (near.data.far) near.data.far.write(c); else near.data.wait.push(c) }) },
      close(near) { if (near.data.held) open--; near.data.far?.end() },
    },
  })

  const jobs = Object.entries(GROUPS).flatMap(([group, g]) => Array.from({ length: g.n }, (_, i) => ({ group: group as Group, i })))
  const seen = await Promise.all(jobs.map(({ group, i }) => new Promise<{ group: Group; got: string; wait: number }>(done => {
    const w = new Worker(import.meta.path, { smol: true })
    w.onmessage = e => { done({ group, ...e.data }); w.terminate() }
    w.onerror = e => done({ group, got: `error ${e.message}`, wait: 0 })
    w.postMessage({ group, nick: `${group.slice(0, 5)}${i}`, port: road.port, deadline, trace, ms })
  })))
  server.kill()
  await server.exited
  road.stop(true)
  const store = new Store(join(data, 'game.sqlite')), held = store.held().length
  let bad = 0
  for (const [k, g] of Object.entries(GROUPS)) {
    const mine = seen.filter(s => s.group === k), ok = mine.filter(s => s.got === g.want), waits = ok.map(s => s.wait).sort((a, b) => a - b)
    bad += mine.length - ok.length
    console.log(`${ok.length === mine.length ? '통과' : '실패'} | ${g.what} | ${ok.length}/${mine.length} ${g.want} | 결과까지 중간 ${(waits[waits.length >> 1] / 1000).toFixed(1)}초, 최대 ${(waits.at(-1)! / 1000).toFixed(1)}초${ok.length === mine.length ? '' : ' | ' + mine.filter(s => s.got !== g.want).map(s => s.got).join(', ')}`)
  }
  console.log(`길: 동시 최대 ${peak}, 자리가 없어 매달림 ${crowded}, 끊음 ${dropped} | 확인 필요로 보관 ${held}`)
  rmSync(data, { recursive: true })
  process.exit(bad || held !== GROUPS.silent.n ? 1 : 0)
}

self.onmessage = async (e: MessageEvent<{ group: Group; nick: string; port: number; deadline: number; trace: string; ms: number }>) => {
  const { group, nick, port, deadline, trace, ms } = e.data, box = new Map<string, string>(), Real = WebSocket, rand = (a: number, b: number) => a + Math.random() * (b - a)
  let signal = true
  class Phone extends Real { constructor(url: string) { super(signal ? url : 'ws://127.0.0.1:9/', { headers: { origin: `http://127.0.0.1:${port}` } } as never) } }
  Object.assign(globalThis, { WebSocket: Phone, location: { hostname: '127.0.0.1', origin: `http://127.0.0.1:${port}`, pathname: '/kimm-treasure/' }, localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) } })
  const net = await import('../src/net'), until = (t: number) => Bun.sleep(Math.max(0, t - Date.now()))
  await Bun.sleep(rand(0, 6000))
  net.token.set(net.newToken())
  const me = await net.ask({ t: 'join', nick, token: net.token.get() })
  if (me.t !== 'welcome') return postMessage({ got: `join ${me.t}`, wait: 0 })
  const run = me.next.find(t => t.mode === 'c1')!.run, finish = group === 'over' ? deadline + rand(13_000, 20_000) : deadline - rand(1000, 6000), go = finish - ms, back = deadline + rand(3000, 20_000)
  if (group === 'silent') { await until(go - 1000); signal = false }
  await until(go)
  const began = performance.now()
  if (group === 'late_go') { signal = false; setTimeout(() => { signal = true }, rand(12_000, 20_000)) }
  setTimeout(() => void net.signalStart(run, began), 1500 + rand(0, 6000))
  if (group === 'cut') { await until(finish - 3000); signal = false }
  await until(finish + 60)
  net.keep({ run, trace, mode: 'c1', worth: -ms })
  if (group === 'cut' || group === 'silent') setTimeout(() => { signal = true }, Math.max(0, back - Date.now()))
  let got = ''
  while (!got && performance.now() - began < MAX_AGO_MS + 60_000) {
    await net.sendKept(r => { got = r.saved ? 'saved' : r.held ? 'held' : 'none' }, (_, why) => { got = why })
    if (!got) await Bun.sleep(signal ? 3000 : 500)
  }
  postMessage({ got: got || 'nothing', wait: Date.now() - Math.max(finish, group === 'cut' || group === 'silent' ? back : 0) })
}
