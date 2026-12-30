import { campus, heightAt, inPoly, type Pt } from '../../shared/campus'
import { IDLE, level, spawn, speedOf, TICK, wrap, type Input } from '../../shared/kart'
import { pilot } from '../../shared/pilot'
import { Race } from '../../shared/race'
import { feelOf, MACHINES } from '../../shared/machines'
import { msOf, PACE, RULES, readPath, readRun, writeRun, type Spot } from '../../shared/tape'
import { COURSE, SOLO, STOPS, type Track } from '../../shared/course'
import { AGAIN, DUEL_PATH, PRESS_EVERY, type Hear, type Member } from '../../shared/duel'
import { OUT } from '../../shared/arena'
import { FIRST } from '../../shared/laid'
import { Mirror } from '../../shared/mirror'
import { MAX_RUN_MS } from '../../shared/rules'
import { along, Ways } from '../../shared/way'
import { aboveKeyboard } from '../keyboard'
import { base, corner } from '../net'
import { quality } from '../quality'
import { soundOn, toggleSound } from '../sound'
import { clearance, time } from '../trees'
import { openWorld } from '../world'
import { Avatar } from './avatar'
import { Beat } from './beat'
import { Blocks } from './blocks'
import { Controls } from './controls'
import { LOOK } from './look'
import { Chart } from './chart'
import { Friends } from './friends'
import { shine, show, sign, working } from './gifts'
import { Motor } from './noise'
import { Perf } from './perf'
import { Shove } from './shove'
import { Smear } from './smear'
import { Bests, device, measure, meet } from './person'
import { OFFLINE, Records } from './records'
import { RoomPanel, seat } from './room'
import { MARK, stops } from './stops'
import { Marks, Sparkle } from './sparkle'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const query = new URLSearchParams(location.search), go = $<HTMLButtonElement>('go')
/** Where this race goes: the course against the clock, or one made up for friends. */
let course: Track = SOLO
const last1 = () => course.stops.length - 1
let feel = feelOf(0)
const look = LOOK
/** Some private windows keep nothing; then it is remembered for as long as the page is open. */
const kept = new Map<string, string>()
const saved = (k: string, d: string) => { try { return localStorage.getItem('kart-' + k) ?? kept.get(k) ?? d } catch { return kept.get(k) ?? d } }
const save = (k: string, v: string) => { kept.set(k, v); try { localStorage.setItem('kart-' + k, v) } catch { /* private windows may refuse */ } }

/** Takes the address along to a browser that can draw the game. Where copying is refused, the address is there to be copied by hand. */
const carry = async () => {
  const a = $<HTMLInputElement>('address'); a.value = location.href
  let copied = await navigator.clipboard?.writeText(a.value).then(() => true, () => false)
  if (!copied) { a.hidden = false; a.focus(); a.select(); copied = document.execCommand('copy') }
  if (copied) { go.textContent = '복사했어요'; $('why').textContent = '크롬이나 사파리를 열고 주소 칸에 붙여 넣어 주세요.' } else $('why').textContent = '아래 주소를 길게 눌러 복사한 뒤 크롬이나 사파리에 붙여 넣어 주세요.'
}
document.documentElement.dataset.up = '1'
go.hidden = go.disabled = true; $('ride').hidden = false; $('slow').textContent = ''
/** The large files come once; whoever waits long is told so, and a line that has gone dead offers another try instead of standing still for good. */
let files = 0, movedAt = performance.now()
const failed = (why: string, drawable: boolean) => { const typed = $<HTMLInputElement>('nick').value.trim(); if (typed) save('typed', typed); clearInterval(patience); $('slow').textContent = ''; $('menu').classList.add('failed'); $('ride').hidden = true; go.hidden = false; $('why').textContent = why; go.disabled = false; go.textContent = drawable ? '다시 받기' : '주소 복사'; go.onclick = drawable ? () => location.reload() : carry }
const patience = window.setInterval(() => {
  if (performance.now() > 10_000) $('slow').textContent = '처음 한 번이 가장 오래 걸려요. 신호가 약하면 와이파이가 나아요.'
  if (files > 0 && performance.now() - movedAt > 55_000) failed('받는 것이 멈춘 것 같아요. 신호를 확인하고 다시 받아 주세요.', true)
}, 1000)
const { renderer, scene, cam, governor, attend, ready, sharpen } = await openWorld($<HTMLCanvasElement>('view'), {
  waiting: n => { files = n; movedAt = performance.now() },
  progress: p => { $('ride').style.setProperty('--part', String(p)); $('ride').classList.toggle('late', p > 0.5); $('ride').ariaValueNow = String(Math.round(p * 4) * 25); $('part').textContent = `${Math.round(p * 100)}%` },
  failed,
  extra: async () => null,
  even: true,
})
const sparkle = new Sparkle(), marks = new Marks()
document.documentElement.style.setProperty('--mark', MARK)
const rings = stops(time), shove = new Shove(scene), blocks = new Blocks(), known = new Map<string, Ways>()
/** The quickest ways for a machine: grass slows some and parked cars stop most. */
const waysOf = (kind: number) => { const { grass, ram } = feelOf(kind), key = `${grass} ${ram}`, w = known.get(key) ?? new Ways(2, 1 / grass, ram); known.set(key, w); return w }
let ways: Ways
scene.add(blocks.group, rings.group, sparkle.points, marks.mesh)

const perf = __LAB__ ? new Perf(renderer, () => ({ level: governor.level, hz: governor.hz, idle: Math.round(governor.idle * 10) / 10, half: Number(governor.half) }), query.has('perf')) : null
let heard = 0
if (__LAB__) setInterval(() => { if (!running || waiting > 0) heard = 0; else if (++heard === 2 || heard % 5 === 0) perf?.send() }, 4000)
const streaks = $<HTMLCanvasElement>('streaks'), ink = streaks.getContext('2d')!, chart = new Chart($<HTMLCanvasElement>('chart'))
const resize = () => {
  renderer.setSize(innerWidth, innerHeight, false)
  cam.aspect = innerWidth / innerHeight
  streaks.width = innerWidth / 2; streaks.height = innerHeight / 2
  sparkle.tall = renderer.domElement.height * 0.9
}
addEventListener('resize', resize); resize()
aboveKeyboard()

// on glass the gauge sits by the booster it fills, where no left thumb covers it
document.body.classList.toggle('thumbs', quality.phone)
const controls = new Controls($('wheel'), $('drift'), $('fire'), $('touch'))
const LIGHTS = 180
let goAt = 0
let motor: Motor | null = null, kind = (Number(saved('ride', '0')) || 0) % MACHINES.length
let race: Race, mine: Avatar
/** Ticks since a car was pushed aside, counted down, and how long the sign of the gift still shines. */
let shoved = 0, glow = 0, party = 0
let input: Input = IDLE, waiting = 0, running = false, over = false
let tape: Input[] = [], replay: Input[] | null = null, lost = 0
const auto = __LAB__ && query.has('auto')
/** The run's ticket, and the ghost beside it: my own best is driven again from its tape, someone else's is led along its path. */
let ticket: string | null = null, ghost: { race: Race; avatar: Avatar; tape: Input[]; path: Spot[] } | null = null, chosen = saved('ghost', 'top')
const renew = () => { $('why').textContent = '새 판이 나왔어요. 다시 받아 주세요.'; go.textContent = '다시 받기'; go.disabled = false; go.onclick = () => location.reload() }
const records = new Records(COURSE.id, () => { if (!running || over) renew() })

/** The ways to every stop are worked out behind the menu, one at a time. Left to the countdown, a single picture had to wait for all of them. */
let planning = 0
const plan = (stop = 0, w = ways) => { clearTimeout(planning); planning = window.setTimeout(() => { if (w !== ways || stop > last1() || (running && !over && !practice)) return; w.far(stop); plan(stop + 1, w) }, 150) }

/** Friends to race with: the line to their room, and once a race runs, everybody's machines as this phone sees them. */
type Duel = { line: Friends; you: number; go: number; list: Member[]; mirror: Mirror | null
  /** When this race is over for good, on the server's clock; 0 until the first one is home. */
  ends: number
  /** Back on a line that broke; the next word from the server may put the machine elsewhere. */
  back: boolean }
let duel: Duel | null = null, rivals: { id: number; race: Race; avatar: Avatar }[] = []
/** A fresh machine on the start line. */
const setup = () => {
  mine?.remove(scene); ghost?.avatar.remove(scene); ghost = null
  for (const o of rivals) o.avatar.remove(scene)
  rivals = []; $('rank').hidden = true; blocks.clear()
  shove.reset(); shoved = 0; glow = -1; course = SOLO; rings.set(STOPS); feel = feelOf(kind); ways = waysOf(kind); if (document.documentElement.dataset.ready) plan(); $('gift').innerHTML = `${sign(kind)}<span>${MACHINES[kind].gift}</span>`
  race = new Race(nick() || '나', kind); mine = new Avatar(race, scene)
  camA = race.k.a; camY = race.k.y; rear = 0; round = false
}

/** Ticks a note still stays: it goes by the clock of the race, not by the clock on the wall. */
let noteLeft = 0
/** Which race was last told that it touches the edge of the campus, and at which tick. */
let edged: { race?: Race; tick: number } = { tick: 0 }
const say = (text: string, ms = 1100) => { const n = $('note'); n.textContent = text; n.className = 'on'; noteLeft = Math.round(ms / 1000 / TICK) }
const clock = (t: number) => { const s = t * TICK, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}` }
/** Whoever has turned the sound off wants it quiet altogether. */
const buzz = (...ms: number[]) => { if (soundOn()) navigator.vibrate?.(ms) }

const nick = () => $<HTMLInputElement>('nick').value.trim()
/** The sheet shows either the menu or, over the line, the result with the next race right below it. */
const lay = (done: boolean) => {
  fit(false)
  const nameless = done && !nick()
  $('menu').classList.toggle('done', done); $('menu').classList.toggle('nameless', nameless); $('how').hidden = done && !records.settled; $('result').hidden = !done
  $('garage').after($('name'))
  // whoever finished without a name finds the field right under the time
  if (done) { $('result').after(...(nameless ? [$('name')] : []), $('why'), $('who'), go, $('mycode'), $('tell'), $('send'), $('net'), $('ranks'), $('again')); return }
  $('tell').hidden = true; $('result').append($('send')); $('rivals').after($('ranks'))
  $('title').textContent = '기계연 레이스'; $('name').after($('why'), $('who'), $('address'), $('ride'), go, $('net'), $('again')); records.placeCard()
}
/** Where this phone keeps its own best of the course. Another set of rules starts afresh. */
const own = (what: string) => `${what}-${COURSE.id}-${RULES}${corner}`
/** Whose next press means: go, even though the run will not be on the boards. */
let unranked = ''
/** Whether whoever drives now could not be made known to the server, which still takes this browser for the one before. */
let apart = false
/** Why the server would not take the nickname this time, for saying so at the finish. */
let barred = ''
/** Up to two ways on, right under the reason why the race did not start. */
const choose = (...ways: [string, () => void][]) => {
  $('who').hidden = !ways.length
  $('who').replaceChildren(...ways.map(([textContent, onclick]) => Object.assign(document.createElement('button'), { type: 'button', textContent, onclick })))
  if (ways.length) $('who').scrollIntoView({ block: 'nearest' })
}
/** The name already agreed to be the same person's. */
let agreed = ''
const call = (name: string) => { $<HTMLInputElement>('nick').value = name; save('nick', name) }
/** This phone's own best goes with the person: put away under the code of the one who leaves, taken out for the one who comes. */
const bests = new Bests({ get: k => { const v = saved(k, '\0'); return v === '\0' ? null : v }, set: save }, own)
/** Another machine may have been picked while the start button was held. */
const settle = () => { if (race.kind !== kind) { running = false; setup() } }
/** Said once that the page is enlarged. Never twice: a browser may call itself enlarged for good, and its people want to race too. */
let enlarged = false
/** The practice was asked for once more, by someone who already knows it. */
let relearn = false
/** Whoever has left the full screen once does not want it back at every start. */
let shrunk = false
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) shrunk = true })
/** A menu may be enlarged with two fingers; the race is always whole. */
const fit = (whole: boolean) => { document.querySelector<HTMLMetaElement>('meta[name=viewport]')!.content = `width=device-width,initial-scale=1,viewport-fit=cover${whole ? ',maximum-scale=1' : ''}`; document.documentElement.classList.toggle('racing', whole) }
/** A refusal says what happened; this adds what to do, unless it says so itself. */
const andNow = (why: string, todo: string) => /주세요|끝났어요/.test(why) ? why : `${why} ${todo}`
/** Counts the runs, so that a late answer about one is not taken for the next. */
let runs = 0
/** The nickname and the ghost are fetched first. */
const begin = async () => {
  // a browser without sound still gets its race
  try { motor ??= new Motor() } catch (e) { console.warn('no sound', e) }
  motor?.wake()
  // nothing of the last run may be mistaken for the next one
  running = over = false; goAt = 0
  $('why').textContent = ''; choose()
  // some browsers do not let a page undo what two fingers have enlarged, and part of the race would lie outside the screen
  if (!enlarged && (window.visualViewport?.scale ?? 1) > 1.05) {
    go.disabled = true; fit(true); await new Promise(r => setTimeout(r, 300)); go.disabled = false; fit(false)
    if ((window.visualViewport?.scale ?? 1) > 1.05) { enlarged = true; $('why').textContent = '화면을 키운 채예요. 두 손가락으로 줄이거나, 그대로 달리려면 한 번 더 눌러 주세요.'; return }
  }
  // another name may mean another person, whose runs must not take over the name of the one before
  const typed = nick(), before = records.owner, who = meet(typed, before, agreed, n => records.codeOf(n))
  /** Back on this phone, but the server could not be told: off the boards, and never under the name of the other one. */
  let alone = false
  // someone this phone still has the code of is simply back
  if ('back' in who) {
    go.disabled = true; go.textContent = '준비 중'
    // written down first: an answer that comes late must not make their best somebody else's
    bests.to(records.code, records.code)
    const from = records.code, again = unranked === typed, why = await Promise.race([records.link(who.back), new Promise<string>(r => setTimeout(() => r(OFFLINE), again ? 3000 : 12_000))])
    go.disabled = false; go.textContent = '달리기'
    if (records.stale) return renew()
    if (why && !again) { unranked = typed; lay(false); settle(); $('why').textContent = `${why} 지금 달리면 기록이 순위에 안 남아요.`; go.textContent = '순위 없이 달리기'; return }
    bests.to(who.back, from); offers()
    if (why) alone = true; else call(records.name)
  } else if ('same' in who) bests.to(records.code, records.code)
  else {
    lay(false); $('why').textContent = `${device()}에는 ${before} 기록이 있어요. 같은 사람인가요?`
    choose(['이름만 바꾸기', () => { agreed = typed; void begin() }], ['새 사람으로 달리기', () => { bests.to('', records.code); records.fresh(); void begin() }]); return
  }
  go.disabled = true; go.textContent = '준비 중'; barred = ''
  // the ghost is asked for at the same time: nobody waits for one and then for the other
  const from = performance.now(), soon = chosen === 'none' || chosen === 'mine' ? null : records.ghost(COURSE.id, chosen as 'top' | 'above')
  // whoever wants to be on the boards is not sent off on a run that cannot count: a crowded server is waited for, and what it says is shown
  apart = alone
  const name = nick(), sure = unranked === name, slow = setTimeout(() => { $('why').textContent = '사람이 많아 차례를 기다리는 중이에요…' }, 2500)
  const why = name && !alone ? await Promise.race([records.join(name).then(w => (barred = w)), new Promise<string>(r => setTimeout(() => r(''), sure ? 3000 : 9000))]) : ''
  clearTimeout(slow); $('why').textContent = ''; unranked = ''
  const mineTape = saved(own('tape'), ''), best = mineTape ? { nick: '내 최고', tape: mineTape, path: '' } : null, theirs = soon && await Promise.race([soon, new Promise<null>(r => setTimeout(() => r(null), Math.max(1500, 3000 - performance.now() + from)))])
  go.disabled = false
  // into a room of friends meanwhile
  if (duel) { go.textContent = '달리기'; return }
  if (records.stale) return renew()
  if (name && !alone && records.knows(name)) { bests.named(records.code); call(records.name) }
  go.textContent = '달리기'
  if (/닉네임|한글|이미/.test(why)) {
    lay(false); settle(); $('why').textContent = why
    if (!/이미/.test(why)) { $('nick').focus(); return }
    const other = `${name.replace(/\d$/, '').slice(0, 9)}${(Number(/\d$/.exec(name)?.[0] ?? 1) + 1) % 10}`
    choose([`${other} 이름으로`, () => { agreed = other; call(other); void begin() }], ['내 이름이에요', () => { choose(); $<HTMLDetailsElement>('move').open = true; $('code').focus() }]); return
  }
  if (name && !sure && !records.closed && !records.knows(name)) { unranked = name; settle(); $('why').textContent = `${why || OFFLINE} 지금 달리면 기록이 순위에 안 남아요.`; go.textContent = '순위 없이 달리기'; return }
  if (quality.phone && document.fullscreenEnabled && !document.fullscreenElement && !shrunk) document.documentElement.requestFullscreen().catch(() => {})
  const start = () => {
  // the page may have been left while the server was asked
  motor?.wake()
  if (!history.state?.race) history.pushState({ race: true }, '')
  fit(true); runs++; toward = -1; setup(); ticket = null; tape = []; waiting = LIGHTS; running = true; lost = 0; replayAt = 0; owed = 0
  $('menu').hidden = true; $('hud').hidden = $('quit').hidden = $('back').hidden = false; $('fire').hidden = $('touch').hidden = !quality.phone
  goAt = performance.now() + LIGHTS * TICK * 1000
  // with nobody on the board yet, my own best is still someone to race
  const g = chosen === 'none' ? null : theirs ?? best, own0 = g && 'tape' in g ? readRun(g.tape, 60 * 600) : null, led = g?.path ? readPath(g.path) : null, again = own0?.tape ?? [], path = led?.spots ?? []
  if (g && again.length + path.length) { const r = new Race(g.nick, own0?.kind ?? led?.kind ?? 0); ghost = { race: r, avatar: new Avatar(r, scene, true), tape: again, path } }
  $('gap').hidden = !ghost
  // a run no thumb has driven gets no ticket
  ticket = auto || replay ? null : records.start(nick(), COURSE.id, goAt)
  say(ticket ? '이 판은 순위에 올라가요' : records.closed ? '마감 뒤라 연습이에요' : nick() ? '연결이 약해 연습이에요' : '닉네임을 쓰면 순위에 올라가요', 2400)
  }
  lay(false)
  const known = saved('knows3', '') && !relearn; relearn = false
  if (known || auto || replay) start(); else practise(start)
}
let replayAt = 0
/** Before the very first race everybody tries each control once, in front of the gate. Nothing in here is timed, taped or sent. */
type Step = { say: string; touch: string; keys: string; hand: string; done: (p: Practice) => boolean }
/** Everything the practice knows. It is made when the practice begins and thrown away whole when it ends, so nothing of it can reach the race. */
type Practice = { step: number; tried: boolean; since: number; turned: boolean; learnt: Set<number>; beacon: Pt | null; then: () => void }
let practice: Practice | null = null
const ahead = () => race.k.vx * Math.cos(race.k.a) - race.k.vz * Math.sin(race.k.a)
const STEPS: Step[] = [
  { say: '앞으로 가 봐요', touch: '왼쪽에 엄지를 대고 <b>위로</b> 밀어요<br>연습이라 기록에 안 남아요', keys: '<kbd>W</kbd> 나 <kbd>↑</kbd> 를 눌러요<br>연습이라 기록에 안 남아요', hand: 'up', done: () => ahead() > 9 },
  { say: '돌고, 멈추고, 뒤로 가요', touch: '엄지를 <b>옆으로</b> 밀었다가 <b>아래로</b> 당겨요', keys: '<kbd>A</kbd> <kbd>D</kbd> 로 돌고 <kbd>S</kbd> 로 멈춰서 뒤로', hand: 'round', done: p => { p.turned ||= Math.abs(input.steer) > 5 && Math.abs(ahead()) > 3; return p.turned && ahead() < -1.5 } },
  { say: '드리프트로 게이지를 모아요', touch: '달리며 돌 때 오른쪽 <b>드리프트</b>를 꾹 눌러요', keys: '달리며 돌 때 <kbd>스페이스</kbd> 를 꾹 눌러요', hand: 'drift', done: () => race.k.slid > 0.1 },
  { say: '부스터를 써 봐요', touch: '게이지가 차면 켜져요. <b>부스터</b>를 누르면 빨라져요', keys: '게이지가 차면 켜져요. <kbd>Shift</kbd> 나 <kbd>E</kbd> 를 누르면 빨라져요', hand: 'fire', done: () => race.k.boost > 0 },
  { say: '빛 기둥이 목적점이에요', touch: '자홍색 <b class="beam">빛 기둥</b> 안으로 들어가요', keys: '자홍색 <b class="beam">빛 기둥</b> 안으로 들어가요', hand: '', done: p => !!p.beacon && Math.hypot(race.k.x - p.beacon[0], race.k.z - p.beacon[1]) < 9 },
]
/** Goes to one of the steps, or on to the race behind the last one. */
const teach = (p: Practice, to: number) => {
  if (p !== practice) return
  const s = STEPS[to], el = $('teach')
  if (!s) { stopTeaching(); save('knows3', '1'); p.then(); return }
  Object.assign(p, { step: to, tried: false, since: performance.now(), turned: false })
  // drifting needs a run-up and the beam has to stand ahead, wherever the step before has led
  if (s.hand === 'drift' || s.hand === '') { Object.assign(race.k, spawn()); mine.keep(); camA = race.k.a }
  // a practice booster, so that nobody has to fill the gauge first
  if (s.hand === 'fire') race.k.stock = Math.max(1, race.k.stock)
  p.beacon = s.hand === '' ? along(ways.path(race.k.x, race.k.z, 0, 80), 55) : null
  rings.show(-1); if (p.beacon) rings.put(p.beacon)
  el.innerHTML = `<small>${STEPS.map((_, i) => `<i class="${p.learnt.has(i) ? 'done' : i === to ? 'now' : ''}"></i>`).join('')}<b>${to + 1} / ${STEPS.length}</b></small><strong>${s.say}</strong><span>${quality.phone ? s.touch : s.keys}</span>${s.hand ? '' : `<em>${sign(kind)}<span>내 능력 <b>${MACHINES[kind].gift}</b><br>${MACHINES[kind].tells}</span></em>`}`
  document.body.dataset.hand = quality.phone ? s.hand : ''
}
const stopTeaching = () => { practice = null; running = false; goAt = 0; document.body.classList.remove('practice'); delete document.body.dataset.hand; $('teach').hidden = $('skip').hidden = true; setup() }
const practise = (then: () => void) => {
  motor?.wake()
  if (!history.state?.race) history.pushState({ race: true }, '')
  fit(true); setup(); ticket = null; tape = []; waiting = 0; running = true; lost = 0; owed = 0; goAt = performance.now()
  $('menu').hidden = true; $('hud').hidden = $('quit').hidden = $('back').hidden = $('teach').hidden = $('skip').hidden = false; $('fire').hidden = $('touch').hidden = !quality.phone
  document.body.classList.add('practice')
  practice = { step: 0, tried: false, since: 0, turned: false, learnt: new Set(), beacon: null, then }
  teach(practice, 0)
}
/** Set while the question whether to leave stands. */
let leaving = 0, askedAt = 0
const stay = () => { clearTimeout(leaving); leaving = 0; $('quit').textContent = '그만'; $('quit').classList.remove('sure') }
/** Throwing a race away takes a second press, so that a thumb that slips costs nothing. In the practice and before the start there is nothing to lose yet. */
const leave = () => {
  const among = !!duel?.mirror
  if (practice || (waiting > 0 && !among)) return quit()
  if (leaving) { if (performance.now() - askedAt > 350) quit(); return }
  askedAt = performance.now(); leaving = window.setTimeout(stay, 3500)
  $('quit').textContent = '한 번 더'; $('quit').classList.add('sure'); say(among ? '한 번 더 누르면 방에서 나가요. 친구들은 계속 달려요' : '한 번 더 누르면 나가요. 이번 기록은 사라져요', 3500)
}
const quit = () => { relearn = false; stay(); fit(false); if (history.state?.race) history.back(); perf?.send(); if (duel) leaveRoom(); if (practice) stopTeaching(); goAt = 0; running = false; over = false; ticket = null; motor?.quiet(); $('big').textContent = ''; $('teach').hidden = $('hud').hidden = $('touch').hidden = $('quit').hidden = $('back').hidden = $('fire').hidden = true; $('menu').hidden = false; $('again').hidden = !saved('knows3', ''); $('note').className = ''; setup(); governor.probe(); void records.poll() }

const finish = () => {
  stay(); perf?.send(); over = true; motor?.win(); buzz(60); $('quit').hidden = $('back').hidden = $('fire').hidden = $('touch').hidden = true
  const t = race.done, here0 = Number(saved(own('best'), '0')), { old, first, record } = measure(t, here0, apart || !nick() ? 0 : Math.round(records.best / 1000 / TICK), !apart && records.sure && (!!nick() || !records.name)), sending = ticket !== null, ahead = ghost && !ghost.race.done
  $('big').textContent = ahead ? '이겼다!' : '완주!'
  // paper flies for a new best only, and not for whoever asked for less motion
  party = record && look.fovBoost ? 150 : 0
  if (!here0 || t < here0) { save(own('best'), String(t)); save(own('tape'), writeRun({ kind: race.kind, tape })) }
  // kept and sent at once: whoever closes the page on the finish line still has the record
  const news = $('news'), of = runs, late = t * TICK * 1000 > MAX_RUN_MS - 2000
  news.textContent = sending ? '기록을 보내는 중이에요…' : late ? '10분이 넘어서 순위에는 안 올라가요.' : records.closed ? '마감 뒤라 순위에는 안 올라가요.' : /닉네임|한글|이미|많아요/.test(barred) ? `${barred} 그래서 이 판은 순위에 안 올라가요.` : nick() ? '연결이 약했던 판이라 순위에는 안 올라가요.' : `이름이 없어서 ${device()}에만 남았어요. 이름을 적으면 다음 판부터 순위에 올라가요.`
  $('send').hidden = true
  if (sending) setTimeout(() => { if (runs === of && /보내는 중/.test(news.textContent)) news.textContent = `아직 보내는 중이에요. 닫아도 기록은 ${device()}에 남아요.` }, 5000)
  if (ticket) records.finish(ticket, COURSE.id, writeRun({ kind: race.kind, tape }), msOf(t), o => { if (runs !== of) return; $('send').hidden = o !== ''; news.textContent = typeof o === 'string' ? o && andNow(o, '다시 달려 주세요.') || '이 창을 열어 두면 저절로 보내요. 1월\u00a04일\u00a00시\u00a09분까지 와야 순위에 들어요.' : o.held ? o.alike ? '확인 중이에요. 다른 사람과 아주 비슷한 달리기라, 문제없으면 운영자가 순위에 넣어요.' : '늦게 도착해서 확인하고 있어요. 더 할 일은 없고, 1월\u00a04일\u00a0오전에 정해져요.' : o.saved ? `${o.best ? '' : '내 최고 기록으로 '}지금 ${o.rank}위예요.${records.ahead ? ` 바로\u00a0위까지\u00a0${records.ahead}초!` : ''}` : o.alike ? '다른 사람과 아주 비슷한 달리기라 이 판은 순위에 안 들어가요.' : '마감 뒤에 골인한 기록이라 순위에는 안 들어가요.' })
  const show = () => {
    clearTimeout(soon); removeEventListener('touchstart', down); removeEventListener('touchend', tap); removeEventListener('click', tap); removeEventListener('keydown', tap)
    if (!over || runs !== of) return
    fit(false)
    void records.poll()
    $('big').textContent = ''; $('menu').hidden = false; $('fire').hidden = $('touch').hidden = $('hud').hidden = true; go.textContent = '다시 달리기'
    lay(true); $('title').textContent = ahead ? '이겼다!' : '완주!'; $('score').textContent = clock(t); { const [m, s, part] = clock(t).split(/[:.]/); $('score').ariaLabel = `${m}분 ${Number(s)}초 ${part}` } $('tell').hidden = false
    $('verdict').textContent = !old ? `${first ? '첫 기록이에요! ' : ''}다음엔 굽은 길에서 드리프트로 부스터를 모아 봐요.` : t === old ? '내 최고와 똑같아요!' : record ? `내 최고 기록! ${((old - t) * TICK).toFixed(2)}초 빨라졌어요.` : `내 최고 ${clock(old)}보다 ${((t - old) * TICK).toFixed(2)}초 늦어요.`; $('verdict').classList.toggle('slower', !record && t !== old)
    $('again').hidden = false; $('menu').scrollTop = 0; if (!nick()) return
    go.focus({ preventScroll: true })
  }
  // a press opens the result at once, except one that was still meant for the race; it ends here, or letting go would press what has just appeared
  // and it has to begin after the finish: a thumb or a key still down from the last bend means nothing here
  let anew = false
  const down = () => { anew = true }, tap = (e: Event) => { if (performance.now() - home < 500 || e.type === 'touchend' && !anew || (e as KeyboardEvent).repeat) return; e.preventDefault(); show() }, home = performance.now(), soon = setTimeout(show, 1400)
  addEventListener('touchstart', down, { passive: true }); addEventListener('touchend', tap, { passive: false }); addEventListener('click', tap); addEventListener('keydown', tap)
}

/** One sixtieth of a second of the race; drawing may happen more or less often than this. */
const tick = (at: number) => {
  if (noteLeft > 0 && --noteLeft === 0) $('note').className = ''
  mine.keep()
  ghost?.avatar.keep()
  if (waiting > 0) {
    controls.read(at)
    if (waiting % 20 === 10) ways.far(Math.min(last1(), Math.floor((LIGHTS - waiting) / 20)))
    if (waiting % 60 === 0) { $('big').textContent = String(waiting / 60); motor?.count(false) }
    if (--waiting === 0) { $('big').textContent = '출발!'; motor?.count(true); setTimeout(() => { if (!over) $('big').textContent = '' }, 650) }
    return
  }
  const k = race.k, was = mine.was
  input = over || auto ? (duel?.mirror && over ? IDLE : pilot(ways, feel, k, course)) : __LAB__ && replay ? replay[replayAt++] ?? IDLE : controls.read(at)
  race.input = input
  if (!over) tape.push(input)
  if (ghost) follow(ghost)
  const lv = level(k.charge), lap = k.lap, home = duel?.mirror ? void together(duel, duel.mirror) : race.advance()
  if (k.drift && !was.drift) motor?.hop()
  if (k.drift && level(k.charge) > lv) motor?.charge(lv + 1)
  if (duel?.mirror?.arena.riders.find(r => r.id === duel!.you)?.pushed === 0) { motor?.bump(7); shake = Math.max(shake, 0.5); buzz(30); burst(k.x, k.y + 0.5, k.z, 8, [1, 0.9, 0.5], 0.14) }
  if (k.spark === 1) { motor?.puff(); kick = Math.max(kick, 0.6); buzz(15) }
  if (k.spark === 2) { motor?.ready(); buzz(18) }
  if (k.spark === 3) { motor?.launch(3); kick = 1; buzz(45) }
  if (k.hit > 3) { motor?.bump(k.hit); shake = Math.max(shake, Math.min(1, k.hit / 14)); buzz(30); burst(k.x, k.y + 0.3, k.z, 9, [1, 0.75, 0.3], 0.12) }
  if (shoved > 0) shoved--
  if (feel.ram && !duel?.mirror && shove.touch(k.x, k.z, k.vx, k.vz)) { shoved = 40; motor?.bump(6); shake = Math.max(shake, 0.4); buzz(30) }
  if (k.land > 4) { motor?.land(k.land); shake = Math.max(shake, k.land / 26); burst(k.x, k.y + 0.2, k.z, 8, [0.62, 0.57, 0.48], 0.6) }
  if (k.land > 4) mine.squash = Math.min(1, k.land / 12)
  if (k.lap > lap) perf?.mark('stop')
  if (k.spark) perf?.mark('boost')
  if (k.lap > lap && !race.done && !practice) { motor?.lap(); buzz(20, 40, 20); say(`${course.stops[lap].name} 통과!${k.lap !== last1() ? '' : course === SOLO ? ' 이제 정문으로!' : ` 이제 골인 지점 ${course.stops[last1()].name}!`}`, 1500) }
  // said when the edge is met, not again and again to whoever drives along it
  if (k.edge) { const anew = edged.race !== race || race.tick - edged.tick >= 90; edged = { race, tick: race.tick }; if (anew) say('캠퍼스 밖이에요. 안으로 돌아가요', 2000) }
  // gas on and going nowhere: say how to get out
  lost = input.gas && speedOf(k) < 1.5 && k.still <= 0 && !over ? lost + 1 : 0
  $('back').classList.toggle('call', lost > 60)
  if (ticket && !over && race.tick * TICK * 1000 > MAX_RUN_MS - 2000) { ticket = null; say('10분이 넘어서 이 판은 연습이에요', 3000) }
  if (home) finish()
  // done, or tried long enough that waiting longer teaches nothing
  const learnt = !!practice && STEPS[practice.step].done(practice)
  if (practice && !practice.tried && (learnt || performance.now() - practice.since > 14_000)) { const p = practice, now = p.step; p.tried = true; if (learnt) { p.learnt.add(now); $('teach').querySelector('.now')?.classList.add('done'); $('teach').querySelector('strong')!.textContent = '✓ 잘했어요'; motor?.lap(); buzz(20) } else $('teach').querySelector('strong')!.textContent = '다음으로 넘어갈게요'; setTimeout(() => { if (p.step === now) teach(p, now + 1) }, learnt ? 450 : 1200) }
  if (party > 0 && --party % 2 === 0) { const s = mine; for (let i = 0; i < 5; i++) sparkle.add(s.x + (Math.random() - 0.5) * 9, s.y + 5 + Math.random() * 2, s.z + (Math.random() - 0.5) * 9, k.vx * 0.6 + (Math.random() - 0.5) * 3, -0.5, k.vz * 0.6 + (Math.random() - 0.5) * 3, PAPER[i], 1, 0.26, 1.7, 1, 2.2) }
}

/** One tick of a race among friends, driven ahead of the server. Coming home is only shown here: it counts once the server says so (arrive), and until then the driver keeps the wheel, because a line that stumbled may put the machine back in front of the finish. */
const together = (d: Duel, m: Mirror) => {
  const me = m.arena.riders.find(r => r.id === d.you)!
  aside(m.step(input).shoved)
  // after a while in another app many ticks are made up at once; the server is past the early ones and would take so many words for a flood
  if (m.tick % PRESS_EVERY === 0 && owed < AGAIN * TICK) { const r = m.recent(AGAIN); d.line.press(r.from, r.list) }
  Object.assign(race.k, me.k); race.tick = m.tick
  if (!!race.done !== !!me.home && !over) $('big').textContent = me.home ? '골인!' : ''
  race.done = me.home
}
/** Home, as this or that one, by the server's word. */
const arrive = (place: number) => {
  stay(); over = true; motor?.win(); buzz(60); party = look.fovBoost ? 150 : 0; $('back').hidden = $('fire').hidden = $('touch').hidden = true
  $('big').textContent = `${place}등!`
  setTimeout(() => { if (duel?.mirror && over) { $('big').textContent = ''; if (rivals.some(o => !o.race.done)) say('남은 친구를 구경해요', 2500) } }, 2600)
}
/** Cars that are shown as pushed away in this race. */
const pushed = new Set<number>()
/** Cars somebody pushed out of the way. */
const aside = (cars: number[]) => {
  const m = duel?.mirror
  if (!m) return
  for (const id of cars) {
    m.arena.track.laid!.gone.add(id)
    if (pushed.has(id)) continue
    pushed.add(id)
    const [x, z] = id >= FIRST ? [m.arena.blocks[id - FIRST].x, m.arena.blocks[id - FIRST].z] : campus.cars[id], by = [...m.arena.riders].sort((a, b) => Math.hypot(a.k.x - x, a.k.z - z) - Math.hypot(b.k.x - x, b.k.z - z))[0].k
    if (id >= FIRST) blocks.push(id, by.x, by.z); else if (shove.touch(by.x, by.z, by.vx, by.vz, id)) shoved = 40
    else shove.away([id])
  }
}
/** Cars this phone took for pushed away, but the server did not, stand where they stood. */
const upright = (m: Mirror) => { for (const id of pushed) if (!m.arena.track.laid!.gone.has(id)) { pushed.delete(id); if (id >= FIRST) blocks.back(id); else shove.back(id) } }
/** Puts everybody where this phone believes them to be, with what the server corrected still melting away. */
const place = (d: Duel, m: Mirror, dt: number) => {
  m.settle(dt)
  for (const r of m.arena.riders) {
    const to = r.id === d.you ? { race, avatar: mine } : rivals.find(o => o.id === r.id)
    if (!to) continue
    // whoever left the room is gone from the road as well
    if (r.home === OUT) { to.avatar.remove(scene); rivals = rivals.filter(o => o !== to); continue }
    const o = m.shift(r.id), was = m.before.get(r.id)!
    to.avatar.was = { ...was, x: was.x + o.x, z: was.z + o.z, a: was.a + o.a }
    Object.assign(to.race.k, r.k, { x: r.k.x + o.x, z: r.k.z + o.z, a: r.k.a + o.a }); to.race.input = r.input; to.race.done = r.home
  }
  // during the count everybody stands still, and the ways are still being worked out one stop at a time
  if (drawn % 12 || waiting > 0) return
  const left = (r: (typeof m.arena.riders)[number]) => (r.home === OUT ? Infinity : r.home ? r.home - 1e6 : ways.left(r.k.x, r.k.z, r.k.lap)), me = m.arena.riders.find(r => r.id === d.you)!, n = 1 + m.arena.riders.filter(r => r !== me && left(r) < left(me)).length
  $('rank').innerHTML = `${n}등<small> / ${m.arena.riders.filter(r => r.home !== OUT).length}${d.ends ? ` · ${Math.max(0, Math.ceil((d.line.local(d.ends) - performance.now()) / 1000))}초` : ''}</small>`
}
/** Whom the camera follows: whoever is home watches those still out. */
const watched = () => (duel?.mirror && over ? rivals.find(o => !o.race.done)?.avatar : null) ?? mine

const startDuel = (d: Duel, m: Extract<Hear, { t: 'plan' }>) => {
  // back on a line that broke: the race here never stopped
  if (d.mirror && d.go === m.go) { const news = m.plan.gone.filter(id => !d.mirror!.arena.track.laid!.gone.has(id)); d.mirror.gone(m.plan.gone); aside(news); return }
  lapped = -1
  const me = m.riders.find(r => r.id === d.you), name = (id: number) => d.list.find(p => p.id === id)?.nick ?? '',
    // the number a friend has in the room stands over their machine as well
    seated = (id: number) => `${seat(id)} ${name(id)}`
  if (!me) return
  motor?.wake()
  if (practice) stopTeaching()
  setup()
  fit(true); document.body.classList.add('among'); pushed.clear()
  d.go = m.go; d.mirror = new Mirror(m.plan, m.riders, d.you)
  course = d.mirror.arena.track; rings.set(course.stops); blocks.show(m.plan.blocks); shove.away(m.plan.gone)
  for (const id of m.plan.gone) if (id >= FIRST) blocks.push(id, 0, 0, true)
  mine.remove(scene); race = new Race(name(d.you), me.kind); mine = new Avatar(race, scene); feel = feelOf(me.kind)
  ways = new Ways(2, 1 / feel.grass, feel.ram, course)
  rivals = m.riders.filter(r => r !== me).map(r => { const q = new Race(seated(r.id), r.kind); return { id: r.id, race: q, avatar: new Avatar(q, scene, false, true) } })
  if (!history.state?.race) history.pushState({ race: true }, '')
  ticket = null; tape = []; waiting = LIGHTS; running = true; over = false; lost = 0; owed = 0; goAt = d.line.local(m.go)
  place(d, d.mirror, 0); camA = race.k.a; camY = race.k.y
  $('menu').hidden = true; $('hud').hidden = $('quit').hidden = $('back').hidden = $('rank').hidden = false; $('gap').hidden = true; $('fire').hidden = $('touch').hidden = !quality.phone
  $('rank').innerHTML = `<small>${m.riders.length}명</small>`
  say(`새 코스! 목적점 ${course.stops.length}곳`, 2600)
  // a page loaded anew after its machine had come home
  const place0 = d.list.find(p => p.id === d.you)?.place; if (place0) arrive(place0)
}
const endDuel = (d: Duel) => { stay(); fit(false); document.body.classList.remove('among'); d.mirror = null; over = running = false; goAt = 0; motor?.quiet(); $('big').textContent = ''; $('hud').hidden = $('touch').hidden = $('quit').hidden = $('back').hidden = $('fire').hidden = true; $('menu').hidden = false; $('menu').scrollTop = 0; setup(); governor.probe() }
const leaveRoom = (why = '') => { const d = duel; duel = null; if (d?.mirror) endDuel(d); d?.line.leave(); lastSeat.set(''); panel.hide(why); history.replaceState(history.state, '', location.pathname) }
/** The place in a room outlives a page that is loaded anew, but not a second visit. */
const lastSeat = { get: (room: string) => { try { const [code, key] = (sessionStorage.getItem('kart-seat') ?? '').split(' '); return code === room ? key ?? '' : '' } catch { return '' } }, set: (v: string) => { try { sessionStorage.setItem('kart-seat', v) } catch { /* private windows may refuse */ } } }
const goIn = (room: string) => {
  try { motor ??= new Motor() } catch (e) { console.warn('no sound', e) }
  motor?.wake()
  // a place taken a moment ago would stay behind, never ready, and hold everybody up
  duel?.line.leave()
  const d: Duel = duel = { you: -1, go: 0, list: [], mirror: null, ends: 0, back: false, line: new Friends(`${base.replace(/^http/, 'ws')}/duel`, room ? { t: 'enter', room, nick: nick(), kind } : { t: 'open', nick: nick(), kind }, {
    room: m => { if (duel !== d) return; lastSeat.set(`${m.code} ${m.key}`); d.you = m.you; d.list = m.list; if (d.mirror && m.go !== d.go) endDuel(d); const me = m.list.find(p => p.id === m.you); if (d.mirror && !over && me?.place) arrive(me.place); else if (d.mirror && m.ends && !d.ends && !over) say('첫 골인! 1분 안에 들어와요', 2600); d.ends = m.ends; panel.show(m.code, m.you, m.list, m.go > 0); history.replaceState(history.state, '', `${location.pathname}?room=${m.code}`); const off = m.list.filter(p => p.raced && !p.here && p.id !== m.you); if (d.mirror && off.length) say(`${off.map(p => p.nick).join(', ')} 연결 끊김`, 1800) },
    plan: m => { if (duel === d) startDuel(d, m) },
    state: b => { if (!d.mirror) return; aside(d.mirror.told(b)); upright(d.mirror); race.tick = d.mirror.tick; /* they are off already: whoever comes back now must not count to three first */ if (waiting > 0 && d.mirror.tick > 0) { waiting = 0; $('big').textContent = '' } if (d.back) { d.back = false; if (d.mirror.moved > 4) say('다시 붙었어요. 끊긴 동안 멈춰 있던 자리예요', 2200) } },
    gone: cars => { d.mirror?.gone(cars); aside(cars) },
    end: () => { if (duel === d && d.mirror) endDuel(d) },
    shaky: now => { d.back = !now; if (duel === d && d.mirror) say(now ? '연결이 끊겨 다시 붙는 중이에요' : '다시 붙었어요', now ? 4000 : 1200) },
    shut: why => { if (duel === d) leaveRoom(why) },
  }, room && lastSeat.get(room)) }
}
const panel = new RoomPanel({ open: () => goIn(''), enter: goIn, ready: yes => duel?.line.say({ t: 'set', nick: nick(), kind, ready: yes }), leave: () => leaveRoom() })

const burst = (x: number, y: number, z: number, n: number, c: readonly [number, number, number], size: number) => { for (let i = 0; i < n; i++) sparkle.add(x, y, z, (Math.random() - 0.5) * 7, 1 + Math.random() * 3, (Math.random() - 0.5) * 7, c, 0.8, size, 0.35 + Math.random() * 0.3, 1.6, 8) }
/** Moves the ghost one tick: my own best is driven again, someone else's is led along the path it took. */
const follow = (g: NonNullable<typeof ghost>) => {
  const r = g.race
  if (g.tape.length) { r.input = g.tape[r.tick] ?? IDLE; g.race.advance(); return }
  const n = ++g.race.tick, i = Math.min(g.path.length - 1, Math.floor(n / PACE)), p = g.path[i], q = g.path[Math.min(g.path.length - 1, i + 1)], f = i === g.path.length - 1 ? 0 : (n % PACE) / PACE, k = r.k, mix = (a: number, b: number) => a + (b - a) * f, s = 1 / (PACE * TICK)
  k.x = mix(p.x, q.x); k.y = mix(p.y, q.y); k.z = mix(p.z, q.z); k.a = wrap(p.a + wrap(q.a - p.a) * f)
  k.vx = (q.x - p.x) * s; k.vy = (q.y - p.y) * s; k.vz = (q.z - p.z) * s; k.drift = p.drift; k.boost = p.boost ? 1 : 0
  const stop = course.stops[k.lap]
  if (stop && Math.hypot(k.x - stop.at[0], k.z - stop.at[1]) < stop.r) k.lap++
  if (i === g.path.length - 1) r.done ||= n
}
const PAPER = [[1, 0.8, 0.1], [0.95, 0.25, 0.2], [0.2, 0.55, 1], [0.3, 0.8, 0.4], [1, 1, 1]] as const
let stocked = -1, heading = '', drawn = 0, sped = -1, lapped = -1, gapped = '', fared = ''
/** Turns the arrow towards a spot on the ground, as seen by the camera. */
const point = (dx: number, dz: number) => { $('needle').style.transform = `rotate(${Math.atan2(dx, -dz) - Math.atan2(Math.cos(camA), Math.sin(camA))}rad)` }
let round = false
/** The distance is written only when it reads differently: every write makes a phone lay the row out again. */
const reach = (m: number) => { const text = `${m}m`; if (text !== fared) { fared = text; $('far').textContent = text } }
/** The stop on the way and how near the machine has come to it, to tell whoever drives past. */
let toward = -1, nearest = 0
/** The arrow, the name and how far it still is. The arrow points where the beam of light stands; only where houses force a long way round does it show that way instead. */
const guide = (x: number, z: number) => {
  $('next').hidden = !!practice && !practice.beacon
  if (practice) {
    if (practice.beacon) { const [bx, bz] = practice.beacon; point(bx - x, bz - z); if (heading !== '빛 기둥') $('goal').textContent = heading = '빛 기둥'; reach(Math.round(Math.hypot(bx - x, bz - z))) }
    return
  }
  const next = race.k.lap, s = course.stops[Math.min(next, last1())], to = ways.aim(x, z, next, 26), sx = s.at[0] - x, sz = s.at[1] - z, road = ways.next(x, z, next), left = Number.isFinite(road) ? road : Math.hypot(sx, sz)
  rings.show(next)
  const off = Math.hypot(sx, sz)
  if (next !== toward) { toward = next; nearest = off }
  nearest = Math.min(nearest, off)
  if (nearest < 28 && off > nearest + 22 && running && !over && waiting === 0) { nearest = off; say('빛 기둥 안으로 들어가야 통과!', 2200) }
  const apart = Math.abs(wrap(Math.atan2(to[0] - x, to[1] - z) - Math.atan2(sx, sz)))
  round = apart > (round ? 0.8 : 1.05)
  point(round ? to[0] - x : sx, round ? to[1] - z : sz)
  const text = next >= last1() ? `골인: ${s.name}` : s.name
  if (text !== heading) { heading = text; $('goal').textContent = text }
  reach(Math.max(0, Math.round(left / 10) * 10))
}
let rear = 0, camA = 0, kick = 0, shake = 0, camY = 0

const draw = (part: number, dt: number) => {
  mine.draw(part, dt, time.value, feel, running && waiting === 0, cam.position, sparkle, marks)
  // while large words stand on the screen the names would tangle with them
  for (const o of ghost ? [ghost] : rivals) o.avatar.unnamed = !!$('big').textContent
  for (const o of rivals) o.avatar.draw(part, dt, time.value, feelOf(o.race.kind), running && waiting === 0, cam.position, sparkle, marks)
  ghost?.avatar.draw(part, dt, time.value, feelOf(ghost.race.kind), running && waiting === 0, cam.position, sparkle, marks)
  const eyes = watched(), k = eyes.racer.k, { x, y, z, a } = eyes, v = speedOf(k), pace = v / feel.top, boosting = k.boost > 0, bursting = k.kick > 0 && !boosting, ease = (n: number) => 1 - Math.exp(-dt * n)
  const fx = Math.cos(a), fz = -Math.sin(a), slip = Math.atan2(k.vx * -fz + k.vz * fx, Math.max(1, k.vx * fx + k.vz * fz)), air = k.air > 0.1

  // camera: behind where the kart is going, not where it points, so a slide shows its side
  const along0 = k.vx * fx + k.vz * fz
  rear += ((running && along0 < -1.5 ? 1 : 0) - rear) * ease(3)
  // it looks a little into the bend before the machine is round, and rises when backing up so that what is behind shows
  const aim = wrap(a - (v > 3 && along0 > 0 ? slip : 0) * look.swing + Math.max(-0.16, Math.min(0.16, k.yaw * 0.13)) * Math.min(1, v / 8) + (running || !look.fovBoost ? 0 : time.value * 0.25))
  camA = running ? wrap(camA + wrap(aim - camA) * ease(look.lag)) : aim
  kick *= 1 - ease(2.6); shake = shake < 0.1 ? 0 : shake * (1 - ease(8))
  const tall = cam.aspect < 1 ? 1 : 0
  const back = look.dist * (1 + tall * 0.12) * (1 + 0.1 * Math.min(1, pace) - (boosting && look.fovBoost ? 0.1 : 0)) * (1 + 0.6 * rear), ca = Math.cos(camA), sa = -Math.sin(camA)
  camY += (y - camY) * ease(air ? 5 : 14); if (Math.abs(y - camY) > 6) camY = y
  const jolt = look.shake * (shake * 0.32 + (calm() || !k.off ? 0 : 0.03)), r = () => (Math.random() - 0.5) * 2 * jolt
  cam.position.set(x - ca * back + r(), camY + look.high + tall * 0.55 + rear * 3 + r(), z - sa * back + r())
  // never inside a building: closer when there is one behind
  for (let part = 0.85; part > 0.2 && campus.buildings.some(b => inPoly(cam.position.x, cam.position.z, b.poly)); part -= 0.15) { cam.position.x = x - ca * back * part; cam.position.z = z - sa * back * part }
  cam.position.y = Math.max(cam.position.y, heightAt(cam.position.x, cam.position.z) + 0.7)
  cam.lookAt(x + ca * look.ahead * (1 - 0.9 * rear), camY + 0.75 - tall * 0.35 - (running ? 0 : 0.9), z + sa * look.ahead * (1 - 0.9 * rear))
  cam.rotateZ(eyes.leaning * -look.lean * 4)
  const fov = look.fov + tall * 16 + look.fovTop * Math.min(1.2, pace) ** 2 + look.fovBoost * Math.max(kick, boosting ? 0.6 : bursting ? 0.35 : 0)
  cam.fov += (fov - cam.fov) * ease(6); cam.updateProjectionMatrix()
  clearance.value = back + 4.5
  sparkle.update(dt)

  const rush = running && look.lines > 0 ? Math.max(0, (boosting ? 0.95 : bursting ? 0.6 : 0) + (pace - 0.78) * 1.9) * look.lines : 0
  if (streaks.hidden !== rush <= 0.05) { streaks.hidden = rush <= 0.05; perf?.mark('lines') }
  if (rush > 0.05) {
    ink.clearRect(0, 0, streaks.width, streaks.height)
    const w = streaks.width, h = streaks.height, cx = w / 2, cy = h * 0.44, R = Math.hypot(w, h) / 2
    ink.strokeStyle = '#fff'
    for (let i = 0; i < 26 * Math.min(1.3, rush); i++) { const t = Math.random() * Math.PI * 2, r0 = R * (0.62 + Math.random() * 0.25), r1 = r0 + R * (0.12 + Math.random() * 0.3); ink.globalAlpha = 0.1 + Math.random() * 0.22 * Math.min(1, rush); ink.lineWidth = 0.6 + Math.random() * 1.6; ink.beginPath(); ink.moveTo(cx + Math.cos(t) * r0, cy + Math.sin(t) * r0); ink.lineTo(cx + Math.cos(t) * r1, cy + Math.sin(t) * r1); ink.stroke() }
    ink.globalAlpha = 1
  }
  shove.update(dt); blocks.update(dt)
  show(mine, feel, shove, sparkle, dt)
  if (running) {
    glow = shine(glow, waiting === 0 && working(race.kind, feel, k, input, shoved > 0), dt); $('gift').classList.toggle('on', glow > 0)
    const c = $('charge'), full = k.charge >= 1
    c.className = full ? 'full' : k.drift && k.slid > 0 ? 'fed' : ''; (c.firstElementChild as HTMLElement).style.transform = `scaleX(${Math.min(1, k.charge)})`
    $('fire').classList.toggle('using', boosting)
    if (stocked === 0 && k.stock > 0 && !practice && !saved('fired', '')) { save('fired', '1'); say('게이지가 찼어요. 부스터를 써 봐요', 2200) }
    if (k.stock !== stocked) { stocked = k.stock; $('fire').classList.toggle('on', stocked > 0); for (const row of [$('stock'), $('fire').querySelector('em')!]) [...row.children].forEach((b, i) => b.classList.toggle('on', i < stocked)) }
    $('clock').textContent = clock(race.done || race.tick); if (k.lap !== lapped) { lapped = k.lap; $('lap').lastElementChild!.textContent = `${Math.min(last1(), k.lap)} / ${last1()}` }
    if (!over || !duel) guide(x, z)
    if (Math.round(v * 3.6) !== sped) { sped = Math.round(v * 3.6); $('speed').firstElementChild!.textContent = String(sped) }
    if (ghost && !race.done) { const d = Math.round(ways.left(ghost.race.k.x, ghost.race.k.z, ghost.race.k.lap) - ways.left(k.x, k.z, k.lap)), who = d ? `${ghost.race.nick}보다` : ghost.race.nick, far = d ? `${Math.abs(d)}m ${d < 0 ? '뒤' : '앞'}` : '나란히'; if (Number.isFinite(d) && who + far !== gapped) { gapped = who + far; const [name, by] = $('gap').children; name.textContent = who; by.textContent = far; $('gap').classList.toggle('ahead', d >= 0) } }
    if (++drawn % 3 === 0) chart.draw(eyes.racer, ghost ? [ghost.race] : rivals.map(o => o.race), course.stops)
    motor?.run(Math.min(1.5, pace), k.drift !== 0, boosting || bursting, air)
    if (waiting === 0 && !over && !document.hidden) motor?.play(k.lap === last1())
  }
  if (attend(x, z, camA - Math.PI / 2)) perf?.mark('move')
}

/** On 30 pictures a second a trembling camera looks like a stumbling one. */
const calm = () => governor.hz === 30 || governor.half
const smear = new Smear()
let filming = false, last = performance.now(), owed = 0
const beat = new Beat()
const frame = (told: number) => {
  if (governor.watching(told, running)) return
  const now = filming ? told : beat.at(told, governor.idle)
  if (!filming && beat.again) return
  // every second picture, or every fourth on a fast screen
  if (governor.half && !filming && now - last < 29) return
  const gap = now - last, from = performance.now(), dt = Math.max(0, Math.min(0.1, gap / 1000))
  last = now; time.value = now / 1000
  if (governor.picture(now, running && waiting === 0 && !over)) { resize(); perf?.mark('ratio') }
  if (running) {
    // the server's clock gets clearer while everybody waits for the word to go
    // a few ms either way are only the road; more means that this phone slept and its clock with it
    if (duel?.mirror) { const at = duel.line.local(duel.go); if (waiting > 0 || Math.abs(at - goAt) > 25) goAt = at }
    owed += dt
    if (goAt && !filming) {
      // a run goes by the real clock, so leaving the page does not stop it
      const since = (now - goAt) / 1000, due = since < 0 ? LIGHTS + Math.floor(since / TICK) : LIGHTS + since / TICK, at = waiting > 0 ? LIGHTS - waiting : LIGHTS + race.tick
      owed = Math.min(10, Math.max(0, (due - at) * TICK))
    }
    while (owed >= TICK) { owed -= TICK; tick(filming ? Infinity : now - owed * 1000) }
  }
  if (duel?.mirror) place(duel, duel.mirror, dt)
  draw(running ? owed / TICK : 1, dt)
  renderer.render(scene, cam)
  const fast = speedOf(race.k) / feel.top
  if (calm() && running && waiting === 0 && fast > 0.45) smear.draw(renderer, Math.min(1.4, fast) * 0.1)
  if (perf && running && waiting === 0 && !over && !filming) perf.frame(gap, performance.now() - from, race.k.x, race.k.z, race.tick)
}

const pick = (box: string, now: () => string, act: (v: string) => void) => {
  const show = () => { for (const b of $(box).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value === now())) }
  for (const b of $(box).querySelectorAll('button')) b.onclick = () => { act(b.value); show() }
  show()
}
// a name typed while the game was still coming stays
// typed while the download stood still; it may be a new name, and is treated like one typed just now
const retyped = saved('typed', ''); if (retyped) { save('typed', ''); if (!nick()) $<HTMLInputElement>('nick').value = retyped }
const nickBefore = saved('nick', ''), came = !nick() || nick() === nickBefore ? nickBefore : ''
if (came) $<HTMLInputElement>('nick').value = came; else if (nick()) save('nick', nick())
$('nick').addEventListener('change', () => save('nick', nick())); $('nick').addEventListener('input', () => { choose(); if (!unranked) return; unranked = ''; $('why').textContent = ''; go.textContent = '달리기' }); $('nick').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && !go.disabled) { $('nick').blur(); go.click() } })
$('machines').replaceChildren(...MACHINES.map((m, i) => { const b = Object.assign(document.createElement('button'), { type: 'button', value: String(i) }), face = document.createElement('i'); face.style.backgroundPositionX = `${(i / (MACHINES.length - 1)) * 100}%`; b.append(face, m.name); return b }))
const about = () => {
  const m = MACHINES[kind], b = $('machines').children[kind] as HTMLElement
  $('about').innerHTML = `<span>${sign(kind)}<strong>${m.gift}</strong> ${m.tells}</span><small><b>${m.made ? `기계연 ${m.made}년` : '기계'}</b> ${m.what}</small>`
  $('machines').scrollTo({ left: b.offsetLeft - ($('machines').clientWidth - b.offsetWidth) / 2, behavior: look.fovBoost ? 'smooth' : 'auto' })
}
pick('machines', () => String(kind), v => { kind = Number(v); save('ride', v); about(); if (go.disabled) return; running = false; setup(); duel?.line.say({ t: 'set', nick: nick(), kind, ready: false }) })
about()
pick('ghosts', () => chosen, v => { chosen = v; save('ghost', v) })
/** A rival without a record says so, instead of leaving one alone on the road without a word. */
const offers = () => {
  const mine = !!saved(own('tape'), ''), there = records.size ? (records.place === 1 ? '내 기록' : '기록') : mine ? '내 최고로' : records.known ? '아직 없음' : '기록'
  const said: Record<string, string> = { top: there, above: there, mine: mine ? '기록' : records.place ? '여기엔 없음' : '아직 없음', none: '혼자' }
  for (const b of $('ghosts').querySelectorAll('button')) b.querySelector('small')!.textContent = said[b.value]
}
records.drawn = offers; offers()
$('machines').addEventListener('keydown', e => { const to = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, b = (document.activeElement?.[to > 0 ? 'nextElementSibling' : 'previousElementSibling'] ?? null) as HTMLElement | null; if (!to || !b) return; e.preventDefault(); b.focus(); b.click() })
$('code').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && !e.repeat) $('join').click() })
$('tell').onclick = async () => {
  const text = `기계연 레이스 ${$('score').textContent}! 이 기록을 넘어 봐요.`, url = location.origin + location.pathname
  if (navigator.share) { const told = await navigator.share({ title: '기계연 레이스', text, url }).then(() => true, e => (e as Error).name === 'AbortError'); if (told) return }
  $('tell').textContent = await navigator.clipboard?.writeText(`${text} ${url}`).then(() => true, () => false) ? '복사했어요. 붙여 넣어 보내세요' : '주소 칸의 주소를 보내 주세요'
  setTimeout(() => { $('tell').textContent = '친구에게 보내기' }, 4000)
}
if (!quality.phone) $('how').innerHTML += '<br><span><b>WASD나 방향키</b> 달리기</span>, <span><b>스페이스</b> 드리프트</span>, <span><b>Shift나 E</b> 부스터</span>.<br><span><b>R</b> 도로 위로</span>, <span><b>Esc</b> 그만</span>'
/** The code that was asked about once already, because the next press leaves someone behind. */
let sure = ''
const joinText = $('join').textContent
const unsure = () => { sure = ''; $('join').textContent = joinText }
$('code').addEventListener('input', () => { unsure(); $('moved').textContent = ''; $('moved').className = '' })
$('join').onclick = async () => { const b = $<HTMLButtonElement>('join'), typed = $<HTMLInputElement>('code').value, left = records.leaving(typed)
  if (left && sure !== typed) { sure = typed; b.textContent = '바꾸기'; $('moved').textContent = `지금은 ${left.nick}(코드 ${left.code})예요. 바꿔도 이 코드는 남으니, 맞으면 한 번 더 눌러 주세요.`; return }
  unsure(); b.disabled = go.disabled = true; const from = records.code, why = await records.link(typed); if (!why) { bests.to(records.code, from); offers() } b.disabled = go.disabled = false; settle(); $('moved').className = why ? 'no' : ''; $('moved').textContent = why && andNow(why, '글자를 다시 봐 주세요.'); if (!why) { const n = records.name; $<HTMLInputElement>('nick').value = n; save('nick', n); $('moved').textContent = `이제 ${n} 이름으로 달려요.` } }
const label = () => { $('mute').querySelector('span')!.textContent = soundOn() ? '소리와 떨림 켜짐' : '소리와 떨림 꺼짐'; $('mute').setAttribute('aria-pressed', String(soundOn())); $('hush').setAttribute('aria-pressed', String(soundOn())) }
const hush = () => { toggleSound(); label() }
$('mute').onclick = hush; label()
$('up').onclick = () => $('menu').scrollTo({ top: 0, behavior: look.fovBoost ? 'smooth' : 'auto' })
// a key held since the race presses no button that has just got the focus
go.addEventListener('keydown', e => { if (e.repeat && /^(Enter| )$/.test(e.key)) e.preventDefault() })
// an iPhone shows a pressed button only on a page that listens for touches
document.addEventListener('touchstart', () => {}, { passive: true })
$('whole').onclick = () => records.toggle()
$('send').onclick = () => { $('send').hidden = true; $('news').textContent = '보내는 중이에요…'; void records.poll() }
$('copy').onclick = async () => { const b = $('copy'), done = await navigator.clipboard?.writeText(records.code).then(() => true, () => false); b.textContent = done ? '복사했어요' : '길게 눌러 복사'; setTimeout(() => { b.textContent = '복사' }, 2500) }
// while the other thumb steers, a second finger makes no click
$('back').addEventListener('touchstart', e => { e.preventDefault(); controls.back() }, { passive: false }); $('back').onclick = () => controls.back(); $('back').addEventListener('mousedown', e => e.preventDefault())
$('hush').addEventListener('touchstart', e => { e.preventDefault(); hush() }, { passive: false }); $('hush').onclick = hush; $('hush').addEventListener('mousedown', e => e.preventDefault())
const skip = () => { if (practice) teach(practice, STEPS.length) }
$('skip').addEventListener('touchstart', e => { e.preventDefault(); skip() }, { passive: false }); $('skip').onclick = skip; $('skip').addEventListener('mousedown', e => e.preventDefault())
$('again').onclick = () => { if (go.disabled) return; relearn = true; void begin() }
$('quit').addEventListener('touchstart', e => { e.preventDefault(); leave() }, { passive: false }); $('quit').onclick = leave
// a shortcut of the browser is not meant for the machine
window.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey || e.altKey) && !/^Arrow/.test(e.code)) e.stopImmediatePropagation() }, true)
window.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.repeat && running && (!over || duel?.mirror)) leave() })
// the back button of the phone asks as well, instead of closing the page in the middle of a race
addEventListener('popstate', () => {
  // a room that was left is no longer in the address, or opening the page again would walk back in
  if (!duel && new URLSearchParams(location.search).has('room')) history.replaceState(history.state, '', location.pathname)
  if (!running || (over && !duel?.mirror)) return
  leave(); if (running && !history.state?.race) history.pushState({ race: true }, '')
})
// a stick nobody holds goes back to its own place when the phone is turned
matchMedia('(orientation: portrait)').addEventListener('change', () => { const w = $('wheel'); if (!w.classList.contains('held')) w.style.left = w.style.top = '' })
let awayAt = 0
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { awayAt = performance.now(); return }
  // said once the race has caught up with the clock
  if (running && !over && !practice && waiting === 0 && performance.now() - awayAt > 2000) setTimeout(() => { if (running && !over) say('나가 있는 동안에도 시계가 갔어요', 2600) }, 500)
})
setup(); draw(1, 0.016)
const early = new Avatar(new Race('', 1), scene, true)
await ready()
early.rest()
await governor.look()
settle()
resize()
frame(performance.now())
renderer.setAnimationLoop(frame)
clearInterval(patience); $('slow').textContent = ''; if ($('menu').classList.contains('failed')) { $('menu').classList.remove('failed'); $('why').textContent = ''; save('typed', '') }
$('ride').hidden = true; go.hidden = go.disabled = false; go.textContent = '달리기'; go.onclick = begin; $('friends').hidden = !base.endsWith(DUEL_PATH); $('again').hidden = !saved('knows3', '')
document.documentElement.dataset.ready = '1'
// while the graphics card starts over, and shortly after, the pace says nothing about this phone either
renderer.domElement.addEventListener('webglcontextlost', () => governor.ignore(Infinity))
renderer.domElement.addEventListener('webglcontextrestored', () => governor.ignore(performance.now() + 3000))
/** Whoever comes back from another app, a call or a locked screen goes on where they were. */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { motor?.sleep(); return }
  if (running) motor?.wake()
  duel?.line.wake()
  // the time away says nothing about how fast this phone is
  governor.ignore()
  if (!$('menu').hidden) void records.poll()
})
// after a call a phone only gives the sound back at the next touch
addEventListener('touchend', () => { if (running) motor?.wake() }, { passive: true })
addEventListener('online', () => { if (!$('menu').hidden) void records.poll() })
{ const room = (query.get('room') ?? '').toUpperCase(); if (/^[A-Z2-9]{4}$/.test(room) && !$('friends').hidden) { $('meet').hidden = false; $<HTMLInputElement>('roomcode').value = room; panel.enter() } }
void records.poll(); if (came && nick() === came) void records.join(came, true).then(() => { if (records.name && nick() === came && document.activeElement !== $('nick')) { $<HTMLInputElement>('nick').value = records.name; save('nick', records.name) } })
setInterval(() => { if (!document.hidden && !$('menu').hidden) void records.poll() }, 15_000 + Math.random() * 5000)
void sharpen(() => !running || over)
plan()
if (__LAB__ && query.has('qa')) Object.assign(window, { kart: { get race() { return race }, get mine() { return mine }, high: heightAt, get ghost() { return ghost }, get ticket() { return ticket },
  /** When tick 0 of this race was due, on the page's clock. */
  get zero() { return last - (owed + race.tick * TICK) * 1000 }, records, get me() { return race.k }, get ticks() { return race.tick }, get over() { return over }, get waiting() { return waiting }, get lesson() { return practice ? practice.step : -1 }, get duel() { return duel }, get rivals() { return rivals }, get course() { return course }, get beacon() { return practice?.beacon ?? null }, governor, get input() { return input }, get tape() { return tape }, play: (t: Input[]) => { replay = t; ticket = null }, sound: () => (motor ??= new Motor()).tap(), begin,
  /** Draws exactly one frame ms later, for films made picture by picture. */
  film: (ms: number) => { filming = true; renderer.setAnimationLoop(null); frame(last + ms) }, hint: () => pilot(ways, feel, race.k), get ways() { return ways }, STOPS, cars: campus.cars, get feel() { return feel }, look, cam, renderer, scene, state: () => ({ fps: governor.fps, level: governor.level, info: renderer.info.render }) } })
