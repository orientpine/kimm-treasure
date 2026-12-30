import { heightAt } from '../../shared/campus'
import { FEEL, IDLE, level, speedOf, TICK, wrap, type Input } from '../../shared/kart'
import { pilot } from '../../shared/pilot'
import type { Entry } from '../../shared/wire'
import { ITEMS, Race, type Happening, type Item, type Racer } from '../../shared/race'
import { MACHINES } from '../../shared/machines'
import { drive, RIVALS } from '../../shared/rival'
import { msOf, PACE, RULES, readPath, readTape, writeTape, type Spot } from '../../shared/tape'
import { clearRoad, on, tracks } from '../../shared/tracks'
import { aboveKeyboard } from '../keyboard'
import { base } from '../net'
import { quality } from '../quality'
import { soundOn, toggleSound } from '../sound'
import { clearance, time } from '../trees'
import { openWorld } from '../world'
import { Avatar } from './avatar'
import { Controls } from './controls'
import { LOOK } from './look'
import { Chart } from './chart'
import { Link } from './link'
import { Motor } from './noise'
import { Records } from './records'
import { road } from './road'
import { Marks, Sparkle } from './sparkle'
import { earn, nextTitle, titleOf } from './stars'
import { ICON, Things } from './things'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const query = new URLSearchParams(location.search), go = $<HTMLButtonElement>('go')
const course = tracks[0]
const feel = FEEL, look = LOOK
const saved = (k: string, d: string) => { try { return localStorage.getItem('kart-' + k) ?? d } catch { return d } }
const save = (k: string, v: string) => { try { localStorage.setItem('kart-' + k, v) } catch { /* private windows may refuse */ } }

clearRoad(course)
const { renderer, scene, cam, governor, tex, attend, ready, sharpen } = await openWorld($<HTMLCanvasElement>('view'), {
  progress: p => { if (go.disabled) go.textContent = `${Math.round(p * 100)}%` },
  failed: why => { $('why').textContent = why; go.disabled = false; go.textContent = '다시 받기'; go.onclick = () => location.reload() },
  extra: async () => null,
})
const sparkle = new Sparkle(), marks = new Marks()
const roads = road(course, tex)
scene.add(roads.group, sparkle.points, marks.mesh)

const streaks = $<HTMLCanvasElement>('streaks'), ink = streaks.getContext('2d')!, chart = new Chart($<HTMLCanvasElement>('chart'), course)
const resize = () => {
  renderer.setSize(innerWidth, innerHeight, false)
  cam.aspect = innerWidth / innerHeight
  streaks.width = innerWidth / 2; streaks.height = innerHeight / 2
  sparkle.tall = renderer.domElement.height * 0.9
}
addEventListener('resize', resize); resize()
aboveKeyboard()

const controls = new Controls($('wheel'), $('drift'), { use: $('item'), fire: $('fire') }, $('touch'))
const LIGHTS = 180, SEATS = 8
let ME = 0, link: Link | null = null, goAt = 0
let motor: Motor | null = null, mode: 'party' | 'solo' = saved('mode', 'party') === 'solo' ? 'solo' : 'party', kind = Number(saved('ride', '0')) % MACHINES.length
let race: Race, me: Racer, avatars: Avatar[] = [], mine: Avatar, things: Things
let input: Input = IDLE, waiting = 0, running = false, over = false
let tape: Input[] = [], replay: Input[] | null = null, shown = 0, lost = 0
const auto = __LAB__ && query.has('auto')
/** Time trials: the run's ticket, and the ghost driven beside it from its own tape in a race of its own. */
let ticket: string | null = null, ghost: { race: Race; avatar: Avatar; tape: Input[]; path: Spot[] } | null = null, chosen = saved('ghost', 'top')
const records = new Records(course.id, () => { if (!running || over) { $('why').textContent = '새 판이 나왔어요. 다시 받아 주세요.'; go.textContent = '다시 받기'; go.disabled = false; go.onclick = () => location.reload() } })

/** Puts everyone on the grid: the list from the server, or computers drawn here. */
const setup = (list?: Entry[], seed = (Math.random() * 1e9) | 0) => {
  for (const a of avatars) a.remove(scene)
  things?.remove()
  ghost?.avatar.remove(scene); ghost = null
  race = new Race(course, seed, mode === 'party', id => !link?.racing || id === ME)
  // people start at the back, where there is more to win
  const names = [...RIVALS].sort(() => Math.random() - 0.5)
  if (list) for (const e of list) race.join(e.id, e.nick, e.kind, e.slot)
  else {
    ME = 0
    if (mode === 'party') for (let i = 1; i < SEATS; i++) race.join(i, names[i], i % MACHINES.length, i - 1)
    race.join(ME, nick() || '나', kind, mode === 'party' ? SEATS - 1 : 0)
  }
  me = race.find(ME)!
  avatars = race.racers.map(r => new Avatar(r, course, scene, r.id !== ME)); mine = avatars.find(a => a.racer === me)!
  things = new Things(scene, race)
  camA = me.k.a; camY = me.k.y
}

let noteTimer = 0
const say = (text: string, ms = 1100) => { const n = $('note'); n.textContent = text; n.className = 'on'; clearTimeout(noteTimer); noteTimer = window.setTimeout(() => { n.className = '' }, ms) }
/** The particle that fits a name: 기어가, 볼트가, 베어링이. */
const subject = (name: string) => { const c = name.charCodeAt(name.length - 1) - 0xac00; return name + (c >= 0 && c < 11172 && c % 28 ? '이' : '가') }
const clock = (t: number) => { const s = t * TICK, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}` }
const buzz = (ms: number) => { navigator.vibrate?.(ms) }

const nick = () => $<HTMLInputElement>('nick').value.trim()
const people = new Set<number>()
/** Looks for people first; whatever goes wrong, a race against computers starts instead. */
const begin = () => {
  motor ??= new Motor(); motor.wake()
  link?.close(); link = null; people.clear()
  // nothing of the last race may be mistaken for the next one
  running = over = false; goAt = 0
  if (mode === 'solo') return void alone()
  if (query.has('alone')) return race0()
  $('menu').hidden = true; $('wait').hidden = false; $('wait').textContent = '상대를 찾고 있어요'
  let until = 0
  const count = window.setInterval(() => { if (until) $('wait').textContent = `${crowd}명 모였어요. ${Math.max(0, Math.ceil((until - performance.now()) / 1000))}초 뒤 출발` }, 200)
  let crowd = 1
  const settle = () => { clearInterval(count); $('wait').hidden = true }
  link = new Link(`${base.replace(/^http/, 'ws')}/race`, { t: 'join', course: course.id, nick: nick(), kind }, {
    lobby: (n, left) => { crowd = n; until = performance.now() + left },
    start: s => { settle(); ME = s.you; goAt = s.go; for (const e of s.list) if (e.human) people.add(e.id); race0(s.list, s.seed); if (people.size > 1) say(`사람 ${people.size}명과 함께!`, 2200) },
    put: list => { for (const p of list) { const a = avatars.find(o => o.racer.id === p.id); if (!a || p.id === ME) continue; const from = a.racer.k; race.put(p.id, p.k, p.input, p.tick); a.shift(from) } },
    did: list => { for (const e of list) { race.told(e); heard(e) } },
    left: id => { people.delete(id); const r = race.find(id); if (r && running) say(`${r.nick} 나감. 컴퓨터가 이어 달려요`) },
    over: () => { link = null; results() },
    shaky: () => say('신호가 약해요. 다시 붙는 중', 3000),
    back: () => say('다시 붙었어요', 900),
    lost: () => { settle(); const racing = running && link !== null && goAt > 0; link = null; if (racing) { goAt = 0; say('신호가 끊겨 컴퓨터와 이어 달려요', 2600) } else race0() },
  })
}
/** Where this phone keeps its own best of the course. Another set of rules starts afresh. */
const own = (what: string) => `${what}-${course.id}-${RULES}`
let readying = false
/** A time trial. The nickname and the ghost are fetched first, but nothing waits longer than a moment. */
const alone = async () => {
  $('why').textContent = ''
  go.disabled = readying = true; go.textContent = '준비 중'
  const why = nick() ? await Promise.race([records.join(nick()), new Promise<string>(r => setTimeout(() => r(''), 3000))]) : ''
  const local = saved(own('tape'), ''), g = chosen === 'none' ? null : chosen === 'mine' ? (local ? { nick: '내 최고', tape: local, path: '' } : null) : await Promise.race([records.ghost(course.id, chosen as 'top' | 'above'), new Promise<null>(r => setTimeout(() => r(null), 2500))])
  go.disabled = readying = false
  if (records.stale) return
  go.textContent = '달리기'
  if (why && /닉네임|한글|이미/.test(why)) { $('why').textContent = why; return }
  race0()
  goAt = performance.now() + LIGHTS * TICK * 1000
  const mine = g && 'tape' in g ? readTape(g.tape, 60 * 600) ?? [] : [], path = g?.path ? readPath(g.path) : []
  if (g && mine.length + path.length) { const r = new Race(course, 1, false), who = r.join(99, g.nick, (kind + 1) % MACHINES.length, 0); ghost = { race: r, avatar: new Avatar(who, course, scene, true, true), tape: mine, path } }
  // a run no thumb has driven gets no ticket
  ticket = auto || replay ? null : records.start(nick(), course.id, goAt)
  say(ticket ? '기록전! 순위에 올라가요' : records.closed ? '마감 뒤라 연습이에요' : nick() ? '연결이 약해 연습이에요' : '닉네임을 쓰면 순위에 올라가요', 2400)
}
const race0 = (list?: Entry[], seed?: number) => {
  if (!list) goAt = 0
  setup(list, seed); ticket = null; tape = []; waiting = LIGHTS; running = true; over = false; shown = 0; lost = 0; replayAt = 0
  $('menu').hidden = true; $('hud').hidden = $('quit').hidden = false; $('fire').hidden = !quality.phone; learn = quality.phone && !saved('knows', '') ? 0 : 9; $('touch').hidden = !quality.phone; $('place').hidden = $('item').hidden = mode === 'solo'; $('item').innerHTML = ''; $('results').hidden = true
  owed = 0; sent = 0
  if (quality.phone && document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {})
}
let replayAt = 0
/** The first race on a phone teaches one thing at a time, and waits until it has been done. */
let learn = 9, learnAt = 0
const LESSONS: [string, () => boolean][] = [['<b>왼쪽</b>에 엄지를 대고 좌우로 밀어요', () => Math.abs(input.steer) > 5], ['굽은 길에서 <b>오른쪽을 누른 채</b> 돌면 미끄러지며 게이지가 차요', () => me.k.drift !== 0 && me.k.slid > 0.05], ['길게 미끄러진 뒤 <b>떼면</b> 짧은 부스터가 나가요', () => me.k.kick > 0], ['게이지가 가득 차면 <b>부스터</b>가 하나 생겨요. 두 개까지 모여요', () => me.k.stock > 0], ['곧은 길이나 오르막에서 <b>부스터 단추</b>를 눌러요!', () => me.k.boost > 0]]
const teach = () => {
  const l = LESSONS[learn], el = $('teach')
  if (!l || over) { el.hidden = true; return }
  if (el.hidden || learnAt === 0) { el.innerHTML = l[0]; el.hidden = false; learnAt = race.tick || 1 }
  if (!l[1]() && race.tick - learnAt < 60 * (learn === 3 ? 30 : 14)) return
  learn++; learnAt = 0; el.hidden = true
  if (learn === LESSONS.length) save('knows', '1')
}
const quit = () => { link?.close(); link = null; goAt = 0; running = false; over = false; ticket = null; motor?.quiet(); $('big').textContent = ''; $('teach').hidden = $('hud').hidden = $('touch').hidden = $('quit').hidden = $('item').hidden = $('fire').hidden = true; $('menu').hidden = false; $('note').className = ''; setup() }

const finish = () => {
  if (over) return
  over = true; motor?.win(); $('quit').hidden = true
  const place = race.place(ME), t = me.done, gain = mode === 'party' ? earn(place) : 0, stars = Number(saved('stars', '0')) + gain
  save('stars', String(stars)); party = place <= 3 || mode === 'solo' ? 150 : 0
  $('big').textContent = mode === 'party' ? `${place}위!` : '완주!'
  const old = Number(saved(own('best'), '0')), record = mode === 'solo' && (!old || t < old), sending = mode === 'solo' && ticket !== null
  if (record) { save(own('best'), String(t)); save(own('tape'), writeTape(tape)) }
  // kept and sent at once: whoever closes the page on the finish line still has the record
  const news = Object.assign(document.createElement('span'), { textContent: '기록을 보내는 중이에요…' })
  if (mode === 'solo' && ticket) records.finish(ticket, course.id, writeTape(tape), msOf(t), o => { news.textContent = typeof o === 'string' ? o || '신호가 약해 기록을 이 기기에 보관했어요. 연결되면 저절로 보내요.' : o.held ? '늦게 도착해 운영자가 확인한 뒤 넣어요.' : o.saved ? `순위에 올랐어요. 이 코스 ${o.rank}위${o.best ? '' : ' (내 최고 기록 기준)'}` : '마감 뒤에 골인한 기록이라 순위에는 안 들어가요.' })
  setTimeout(() => {
    if (!over) return
    $('big').textContent = ''; $('menu').hidden = false; $('item').hidden = $('fire').hidden = $('touch').hidden = true; $('hud').hidden = true; go.textContent = '다시 달리기'
    $('how').innerHTML = `기록 <b>${clock(t)}</b>${mode === 'party' ? `<br>별 ${gain ? `<b>+${gain}</b> ` : ''}모두 ${stars}개 · <b>${titleOf(stars)}</b> · ${nextTitle(stars)}` : ''}${mode === 'solo' ? (record ? ' · <b>내 최고 기록!</b>' : ` · 내 최고 ${clock(old)}`) : ''}`
    if (sending) $('how').append(document.createElement('br'), news)
    results()
  }, 2600)
}
const results = () => {
  if (mode !== 'party' || !over || $('menu').hidden) return
  const list = $('results'); list.hidden = false; list.replaceChildren(...race.order().map((r, i) => { const li = document.createElement('li'); li.className = r === me ? 'me' : ''; li.append(`${i + 1}위 `, Object.assign(document.createElement('b'), { textContent: r.nick }), Object.assign(document.createElement('span'), { textContent: r.done ? clock(r.done) : '달리는 중' })); return li }))
}

const heard = (e: Happening) => {
  if (e.t === 'took') { const b = race.boxes[e.box]; burst(b.x, b.y + 0.8, b.z, 10, [1, 0.75, 0.2], 0.16); if (e.who === ME) motor?.pick() }
  if (e.t === 'got' && e.who === ME) { motor?.got(); showItem() }
  if (e.t === 'used') {
    if (e.who === ME) { showItem(); motor?.throw(e.item); if (e.item === 'jet') kick = 1; if (e.item === 'magnet') say(e.prey < 0 ? '앞에 아무도 없어 살짝 가속!' : `${race.find(e.prey)!.nick} 당기기!`) }
    else if (e.prey === ME) say(`${subject(race.find(e.who)!.nick)} 나를 당기는 중!`)
  }
  if (e.t === 'hit') {
    const r = race.find(e.who)!, by = race.find(e.by)?.nick ?? ''
    burst(r.k.x, r.k.y + 0.5, r.k.z, 16, e.saved ? [0.5, 0.85, 1] : [0.5, 0.36, 0.2], 0.4)
    if (e.who === ME) { shake = 1; buzz(60); motor?.bump(14); say(e.saved ? '보호막이 막았다!' : by === '나' ? '내가 던진 것에!' : `${by}에게 당했다!`) }
    else if (e.by === ME) { motor?.got(); say(`${r.nick} 명중!`) }
  }
  if (e.t === 'done' && e.who === ME) finish()
}
let itemShown = '', told = false
const showItem = () => { const want = me.roll > 0 ? 'roll' : me.item ?? ''; if (want === itemShown && want !== 'roll') return; itemShown = want; const el = $('item'); el.className = want ? (want === 'roll' ? 'roll' : 'full') : ''; const kinds = Object.keys(ITEMS) as Item[]; el.innerHTML = want === 'roll' ? ICON[kinds[Math.floor(race.tick / 5) % kinds.length]] : want ? ICON[want as Item] : ''; el.title = want && want !== 'roll' ? ITEMS[want as Item].name : '' }

/** One sixtieth of a second of the race; drawing may happen more or less often than this. */
const tick = (at: number) => {
  for (const a of avatars) a.keep()
  ghost?.avatar.keep()
  if (waiting > 0) {
    controls.read(at)
    if (waiting % 60 === 0) { $('big').textContent = String(waiting / 60); motor?.count(false) }
    if (--waiting === 0) { $('big').textContent = '출발!'; motor?.count(true); setTimeout(() => { if (!over) $('big').textContent = '' }, 650) }
    return
  }
  const k = me.k, was = mine.was
  input = over || auto ? pilot(course, feel, k, { line: 0, skill: 1 }) : __LAB__ && replay ? replay[replayAt++] ?? IDLE : controls.read(at)
  if (auto && me.item && race.tick % 90 === 0) input.use = true
  me.input = input
  if (!link?.racing) for (const r of race.racers) if (r !== me) drive(race, r, id => id === ME)
  if (!over) tape.push(input)
  if (ghost) follow(ghost)
  const lv = level(k.charge), lap = k.lap, events = race.advance()
  if (k.drift && !was.drift) motor?.hop()
  if (k.drift && level(k.charge) > lv) motor?.charge(lv + 1)
  if (k.spark === 1) { motor?.puff(); kick = Math.max(kick, 0.6); buzz(15) }
  if (k.spark === 2) { motor?.ready(); buzz(18); if (!quality.phone && !told) { told = true; say('부스터 하나! 곧은 길에서 ↑ 나 W', 2600) } }
  if (k.spark === 3) { motor?.launch(3); kick = 1; buzz(25) }
  if (k.hit > 3) { motor?.bump(k.hit); shake = Math.max(shake, Math.min(1, k.hit / 14)); buzz(30); burst(k.x, k.y + 0.3, k.z, 9, [1, 0.75, 0.3], 0.12) }
  if (k.land > 4) { motor?.land(k.land); shake = Math.max(shake, k.land / 26); burst(k.x, k.y + 0.2, k.z, 8, [0.62, 0.57, 0.48], 0.6) }
  for (const a of avatars) if (a.racer.k.land > 4) a.squash = Math.min(1, a.racer.k.land / 12)
  if (k.lap > lap && !me.done) { motor?.lap(); buzz(20); say(`${course.legs[lap].to} 통과!${k.lap === course.laps - 1 ? ' 이제 골인까지!' : ''}`, 1500) }
  const s = course.line[k.at]
  lost = k.vx * s.dx + k.vz * s.dz < -2 ? lost + 1 : 0
  if (lost > 40 && lost % 60 === 41) say('거꾸로 가고 있어요!', 1000)
  for (const e of events) heard(e)
  if (link?.racing) { const mine = events.filter(e => e.t !== 'got'); if (mine.length) link.did(mine) }
  else if (over && race.tick % 60 === 0) results()
  teach()
  if (party > 0 && --party % 2 === 0) { const s = mine; for (let i = 0; i < 5; i++) sparkle.add(s.x + (Math.random() - 0.5) * 9, s.y + 5 + Math.random() * 2, s.z + (Math.random() - 0.5) * 9, k.vx * 0.6 + (Math.random() - 0.5) * 3, -0.5, k.vz * 0.6 + (Math.random() - 0.5) * 3, PAPER[i], 1, 0.26, 1.7, 1, 2.2) }
  if (me.roll > 0 && race.tick % 5 === 0) { itemShown = ''; showItem() }
}

const burst = (x: number, y: number, z: number, n: number, c: readonly [number, number, number], size: number) => { for (let i = 0; i < n; i++) sparkle.add(x, y, z, (Math.random() - 0.5) * 7, 1 + Math.random() * 3, (Math.random() - 0.5) * 7, c, 0.8, size, 0.35 + Math.random() * 0.3, 1.6, 8) }
/** Moves the ghost one tick: my own best is driven again, someone else's is led along the path it took. */
const follow = (g: NonNullable<typeof ghost>) => {
  const r = g.race.racers[0]
  if (g.tape.length) { r.input = g.tape[g.race.tick] ?? IDLE; g.race.advance(); return }
  const n = ++g.race.tick, i = Math.min(g.path.length - 1, Math.floor(n / PACE)), p = g.path[i], q = g.path[Math.min(g.path.length - 1, i + 1)], f = i === g.path.length - 1 ? 0 : (n % PACE) / PACE, k = r.k, mix = (a: number, b: number) => a + (b - a) * f, s = 1 / (PACE * TICK)
  k.x = mix(p.x, q.x); k.y = mix(p.y, q.y); k.z = mix(p.z, q.z); k.a = wrap(p.a + wrap(q.a - p.a) * f)
  k.vx = (q.x - p.x) * s; k.vy = (q.y - p.y) * s; k.vz = (q.z - p.z) * s; k.drift = p.drift; k.boost = p.boost ? 1 : 0
}
const PAPER = [[1, 0.8, 0.1], [0.95, 0.25, 0.2], [0.2, 0.55, 1], [0.3, 0.8, 0.4], [1, 1, 1]] as const
let party = 0
let stocked = -1, heading = ''
/** Points along the road to the next stop, with its name and how far it still is. */
const guide = (x: number, z: number) => {
  const k = me.k, leg = Math.min(k.lap, course.laps - 1), way = course.ways[course.owner[k.at]], to = course.line[on(course, k.at, 14)], left = way.leg === leg ? (way.to - k.at) * way.step : 0
  roads.show(leg)
  const turn = Math.atan2(to.x - x, -(to.z - z)) - Math.atan2(Math.cos(camA), Math.sin(camA))
  $('needle').style.transform = `rotate(${turn}rad)`
  const text = leg === course.laps - 1 ? `골인: ${course.legs[leg].to}` : `다음: ${course.legs[leg].to}`
  if (text !== heading) { heading = text; $('goal').textContent = text }
  $('far').textContent = `${Math.max(0, Math.round(left / 10) * 10)}m`
}
let camA = 0, kick = 0, shake = 0, camY = 0

const draw = (part: number, dt: number) => {
  for (const a of avatars) a.draw(part, dt, time.value, feel, running && waiting === 0, cam.position, sparkle, marks)
  ghost?.avatar.draw(part, dt, time.value, feel, running && waiting === 0, cam.position, sparkle, marks)
  things.draw(time.value)
  const k = me.k, { x, y, z, a } = mine, v = speedOf(k), pace = v / feel.top, boosting = k.boost > 0, bursting = k.kick > 0 && !boosting, ease = (n: number) => 1 - Math.exp(-dt * n)
  const fx = Math.cos(a), fz = -Math.sin(a), slip = Math.atan2(k.vx * -fz + k.vz * fx, Math.max(1, k.vx * fx + k.vz * fz)), air = k.air > 0.1

  // camera: behind where the kart is going, not where it points, so a slide shows its side
  const aim = wrap(a - (v > 3 ? slip : 0) * look.swing + (running ? 0 : time.value * 0.25))
  camA = running ? wrap(camA + wrap(aim - camA) * ease(look.lag)) : aim
  kick *= 1 - ease(2.6); shake *= 1 - ease(7)
  const tall = cam.aspect < 1 ? 1 : 0
  const back = look.dist * (1 + tall * 0.12) * (1 + 0.1 * Math.min(1, pace) - (boosting ? 0.1 : 0)), ca = Math.cos(camA), sa = -Math.sin(camA)
  camY += (y - camY) * ease(air ? 5 : 14); if (Math.abs(y - camY) > 6) camY = y
  const jolt = look.shake * (shake * 0.32 + (boosting ? 0.02 : 0) + (k.off ? 0.03 : 0) + (running && !air ? Math.max(0, pace - 0.7) * 0.012 : 0)), r = () => (Math.random() - 0.5) * 2 * jolt
  cam.position.set(x - ca * back + r(), camY + look.high + tall * 0.55 + r(), z - sa * back + r())
  cam.position.y = Math.max(cam.position.y, heightAt(cam.position.x, cam.position.z) + 0.7)
  cam.lookAt(x + ca * look.ahead, camY + 0.75 - tall * 0.35 - (running ? 0 : 0.9), z + sa * look.ahead)
  cam.rotateZ(mine.leaning * -look.lean * 4)
  const fov = look.fov + tall * 16 + look.fovTop * Math.min(1.2, pace) ** 2 + look.fovBoost * Math.max(kick, boosting ? 0.6 : bursting ? 0.35 : 0)
  cam.fov += (fov - cam.fov) * ease(6); cam.updateProjectionMatrix()
  clearance.value = back + 1.5
  sparkle.update(dt)

  const rush = running && look.lines > 0 ? Math.max(0, (boosting ? 0.95 : bursting ? 0.6 : 0) + (pace - 0.78) * 1.9) * look.lines : 0
  ink.clearRect(0, 0, streaks.width, streaks.height)
  if (rush > 0.05) {
    const w = streaks.width, h = streaks.height, cx = w / 2, cy = h * 0.44, R = Math.hypot(w, h) / 2
    ink.strokeStyle = '#fff'
    for (let i = 0; i < 26 * Math.min(1.3, rush); i++) { const t = Math.random() * Math.PI * 2, r0 = R * (0.62 + Math.random() * 0.25), r1 = r0 + R * (0.12 + Math.random() * 0.3); ink.globalAlpha = 0.1 + Math.random() * 0.22 * Math.min(1, rush); ink.lineWidth = 0.6 + Math.random() * 1.6; ink.beginPath(); ink.moveTo(cx + Math.cos(t) * r0, cy + Math.sin(t) * r0); ink.lineTo(cx + Math.cos(t) * r1, cy + Math.sin(t) * r1); ink.stroke() }
    ink.globalAlpha = 1
  }
  if (running) {
    const c = $('charge'), full = k.charge >= 1
    c.className = full ? 'full' : k.drift && k.slid > 0 ? 'fed' : ''; (c.firstElementChild as HTMLElement).style.width = `${k.charge * 100}%`
    if (k.stock !== stocked) { stocked = k.stock; $('fire').classList.toggle('on', stocked > 0); for (const row of [$('stock'), $('fire').querySelector('em')!]) [...row.children].forEach((b, i) => b.classList.toggle('on', i < stocked)) }
    $('clock').textContent = clock(me.done || race.tick); $('lap').textContent = `${Math.min(course.laps, k.lap)} / ${course.laps} 곳`
    guide(x, z)
    $('speed').firstElementChild!.textContent = String(Math.round(v * 3.6))
    if (mode === 'party') { const p = race.place(ME); if (p !== shown) { shown = p; $('place').innerHTML = `<b>${p}</b>위`; $('place').dataset.p = String(p) } }
    chart.draw(race, ME)
    motor?.run(Math.min(1.5, pace), k.drift !== 0, boosting || bursting, air)
    if (waiting === 0 && !over && !document.hidden) motor?.play(k.lap === course.laps - 1)
  }
  attend(x, z, camA - Math.PI / 2)
}

let sent = 0, filming = false, last = performance.now(), owed = 0, frames = 0, fpsAt = last, fps = 60
const frame = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now; time.value = now / 1000; frames++
  if (now - fpsAt > 1000) { fps = (frames * 1000) / (now - fpsAt); frames = 0; fpsAt = now; if (governor.second(fps)) resize() }
  if (running) {
    owed += dt
    if (goAt && !filming && (link || mode === 'solo')) {
      // everyone counts from the same moment on the server's clock; a time trial runs on the real clock too, so leaving the page does not stop it
      const since = ((link ? link.now(now) : now) - goAt) / 1000, due = since < 0 ? LIGHTS + Math.floor(since / TICK) : LIGHTS + since / TICK, at = waiting > 0 ? LIGHTS - waiting : LIGHTS + race.tick
      owed = Math.min(10, Math.max(0, (due - at) * TICK))
    }
    while (owed >= TICK) { owed -= TICK; tick(filming ? Infinity : now - owed * 1000) }
  }
  // after a pause many ticks pass in one frame; the others only need to know where that ended
  if (link?.racing && running && waiting === 0 && race.tick - sent >= 3) { sent = race.tick; link.place(ME, race.tick, me.k, input) }
  draw(running ? owed / TICK : 1, dt)
  renderer.render(scene, cam)
}

const pick = (box: string, now: () => string, act: (v: string) => void) => {
  const show = () => { for (const b of $(box).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value === now())) }
  for (const b of $(box).querySelectorAll('button')) b.onclick = () => { act(b.value); show() }
  show()
}
$<HTMLInputElement>('nick').value = saved('nick', ''); $('nick').addEventListener('change', () => save('nick', nick()))
$('machines').replaceChildren(...MACHINES.map((m, i) => { const b = Object.assign(document.createElement('button'), { type: 'button', value: String(i) }), face = document.createElement('i'); face.style.backgroundPositionX = `${(i / (MACHINES.length - 1)) * 100}%`; b.append(face, m.name); return b }))
const about = () => {
  const m = MACHINES[kind], b = $('machines').children[kind] as HTMLElement
  $('about').replaceChildren(Object.assign(document.createElement('b'), { textContent: m.made ? `기계연 ${m.made}년` : '중장비' }), ` ${m.what}`)
  $('machines').scrollTo({ left: b.offsetLeft - ($('machines').clientWidth - b.offsetWidth) / 2, behavior: 'smooth' })
}
pick('machines', () => String(kind), v => { kind = Number(v); save('ride', v); about(); if (go.disabled || link) return; running = false; setup() })
about()
const modes = () => { $('ghosts').hidden = mode !== 'solo' }
pick('modes', () => mode, v => { if (readying) return; mode = v as typeof mode; save('mode', v); modes() })
pick('ghosts', () => chosen, v => { chosen = v; save('ghost', v) })
modes()
$('how').innerHTML = quality.phone ? '<b>목적점 여섯 곳</b>을 차례로 찍고 정문에 골인! <b>왼쪽 엄지</b>로 방향, 굽은 길에서 <b>오른쪽을 누르면</b> 미끄러지고, 떼면 짧은 부스터! 게이지로 모은 <b>큰 부스터</b>는 곧은 길에서!' : '<b>목적점 여섯 곳</b>을 차례로 찍고 정문에 골인! 방향키나 A, D로 방향, <b>스페이스를 누른 채</b> 돌면 미끄러지고, 떼면 짧은 부스터! 게이지로 모은 <b>큰 부스터</b>는 <b>↑ 나 W</b>, 아이템은 <b>시프트</b>'
const label = () => { $('mute').textContent = soundOn() ? '소리 끄기' : '소리 켜기' }
$('mute').onclick = () => { toggleSound(); label() }; label()
// while the other thumb steers, a second finger makes no click
$('quit').addEventListener('touchstart', e => { e.preventDefault(); quit() }, { passive: false }); $('quit').onclick = quit
setup(); draw(1, 0.016)
await ready()
frame(performance.now())
renderer.setAnimationLoop(frame)
go.disabled = false; go.textContent = '달리기'; go.onclick = begin
document.documentElement.dataset.ready = '1'
void records.poll(); if (nick()) void records.join(nick())
setInterval(() => { if (!document.hidden && !$('menu').hidden) void records.poll() }, 15_000 + Math.random() * 5000)
void sharpen(() => !running || over)
if (__LAB__ && query.has('qa')) Object.assign(window, { kart: { get race() { return race }, get link() { return link }, get id() { return ME }, get avatars() { return avatars }, get ghost() { return ghost }, get ticket() { return ticket },
  /** When tick 0 of this race was due, on the page's clock. */
  get zero() { return last - (owed + race.tick * TICK) * 1000 }, records, get racer() { return me }, get me() { return me.k }, get ticks() { return race.tick }, get over() { return over }, get waiting() { return waiting }, get input() { return input }, get tape() { return tape }, play: (t: Input[]) => { replay = t; ticket = null }, sound: () => (motor ??= new Motor()).tap(), begin,
  /** Draws exactly one frame ms later, for films made picture by picture. */
  film: (ms: number) => { filming = true; renderer.setAnimationLoop(null); frame(last + ms) }, hint: () => pilot(course, feel, me.k, { line: 0, skill: 1 }), course, feel, look, cam, renderer, scene, state: () => ({ fps, level: governor.level, info: renderer.info.render }) } })
