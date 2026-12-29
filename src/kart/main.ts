import { IDLE, level, spawn, speedOf, step, TICK, wrap, type Feel, type Input, type Kart } from '../../shared/kart'
import { pilot } from '../../shared/pilot'
import { clearRoad, track } from '../../shared/tracks'
import { quality } from '../quality'
import { clearance, time } from '../trees'
import { openWorld } from '../world'
import { Controls } from './controls'
import { styles, type Look } from './look'
import { excavator } from './machines'
import { Motor } from './noise'
import { road } from './road'
import { Marks, Sparkle } from './sparkle'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const query = new URLSearchParams(location.search), go = $<HTMLButtonElement>('go')
const course = track(query.get('course') ?? 'short'), style = styles[query.get('feel') ?? 'E'] ?? styles.E
const feel: Feel = { ...style.feel }, look: Look = { ...style.look }

clearRoad(course)
const { renderer, scene, cam, governor, tex, attend, ready, sharpen } = await openWorld($<HTMLCanvasElement>('view'), {
  progress: p => { if (go.disabled) go.textContent = `${Math.round(p * 100)}%` },
  failed: why => { $('why').textContent = why; go.disabled = false; go.textContent = '다시 받기'; go.onclick = () => location.reload() },
  extra: async () => null,
})
const machine = excavator([1, 0.62, 0.02]), sparkle = new Sparkle(), marks = new Marks()
scene.add(road(course, tex), machine.root, sparkle.points, marks.mesh)

const streaks = $<HTMLCanvasElement>('streaks'), ink = streaks.getContext('2d')!
const resize = () => {
  renderer.setSize(innerWidth, innerHeight, false)
  cam.aspect = innerWidth / innerHeight
  streaks.width = innerWidth / 2; streaks.height = innerHeight / 2
  sparkle.tall = renderer.domElement.height * 0.9
}
addEventListener('resize', resize); resize()

const controls = new Controls($('wheel'), $('drift'), $('item'), $('touch'))
let motor: Motor | null = null
let me = spawn(course, 0), was: Kart = { ...me }, input: Input = IDLE, ticks = 0, waiting = 0, running = false, over = false, auto = query.has('auto')
const LIGHTS = 180
const say = (text: string, ms = 1100) => { const n = $('note'); n.textContent = text; n.className = 'on'; clearTimeout(noteTimer); noteTimer = window.setTimeout(() => { n.className = '' }, ms) }
let noteTimer = 0, tape: Input[] = [], replay: Input[] | null = null, lapAt = 0, best = Infinity
const clock = (t: number) => { const s = t * TICK, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}` }

const begin = () => {
  motor ??= new Motor(); motor.wake()
  me = spawn(course, 0); was = { ...me }; ticks = 0; tape = []; waiting = LIGHTS; running = true; over = false; lapAt = 0; best = Infinity
  camA = me.a; $('menu').hidden = true; $('hud').hidden = false; $('touch').hidden = !quality.phone
  if (quality.phone && document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {})
}

/** One sixtieth of a second of the race; drawing may happen more or less often than this. */
const tick = () => {
  was = { ...me }
  if (waiting > 0) {
    if (waiting % 60 === 0) { $('big').textContent = String(waiting / 60); motor?.count(false) }
    if (--waiting === 0) { $('big').textContent = '출발!'; motor?.count(true); setTimeout(() => { $('big').textContent = '' }, 650) }
    return
  }
  input = replay && !over ? replay[ticks] ?? IDLE : auto || over ? pilot(course, feel, me, { line: 0, skill: 1 }) : controls.read()
  const lv = level(feel, me.charge), lap = me.lap
  step(course, feel, me, input)
  if (!over) { ticks++; tape.push(input) }
  if (me.drift && !was.drift) motor?.hop()
  if (me.drift && level(feel, me.charge) > lv) { motor?.charge(lv + 1); navigator.vibrate?.(12) }
  if (me.spark) { motor?.launch(me.spark); kick = 1; navigator.vibrate?.(25) }
  if (me.hit > 3) { motor?.bump(me.hit); shake = Math.max(shake, Math.min(1, me.hit / 14)); navigator.vibrate?.(30); burst(me, 9, [1, 0.75, 0.3], 0.12) }
  if (me.land > 4) { motor?.land(me.land); squash = Math.min(1, me.land / 12); shake = Math.max(shake, me.land / 26); burst(me, 8, [0.62, 0.57, 0.48], 0.6) }
  if (me.lap > lap && me.lap > 0) {
    const t = ticks - lapAt; lapAt = ticks; best = Math.min(best, t)
    if (me.lap >= course.laps && !over) { over = true; motor?.win(); $('big').textContent = '완주!'; say(`${clock(ticks)}`, 6000); setTimeout(() => { $('big').textContent = ''; $('menu').hidden = false; go.textContent = '다시 달리기'; $('how').innerHTML = `기록 <b>${clock(ticks)}</b> · 가장 빠른 바퀴 <b>${clock(best)}</b>` }, 2600) }
    else { motor?.lap(); say(me.lap === course.laps - 1 ? `마지막 바퀴! ${clock(t)}` : `${clock(t)}`, 1600) }
  }
}

const SPARK = [[0.6, 0.6, 0.62], [0.25, 0.7, 1], [1, 0.6, 0.1], [1, 0.25, 0.65]] as const
const burst = (k: Kart, n: number, c: readonly [number, number, number], size: number) => { for (let i = 0; i < n; i++) sparkle.add(k.x, k.y + 0.3, k.z, (Math.random() - 0.5) * 7, 1 + Math.random() * 3, (Math.random() - 0.5) * 7, c, 0.8, size, 0.35 + Math.random() * 0.3, 1.6, 8) }
let camA = 0, kick = 0, shake = 0, squash = 0, lean = 0, dive = 0, spin = 0, wobble = 0, camY = 0, narrow = 0

const draw = (part: number, dt: number) => {
  const mix = (a: number, b: number) => a + (b - a) * part, x = mix(was.x, me.x), y = mix(was.y, me.y), z = mix(was.z, me.z), a = was.a + wrap(me.a - was.a) * part
  const v = speedOf(me), pace = v / feel.top, boosting = me.boost > 0, ease = (k: number) => 1 - Math.exp(-dt * k)
  const fx = Math.cos(a), fz = -Math.sin(a), slip = Math.atan2(me.vx * -fz + me.vz * fx, Math.max(1, me.vx * fx + me.vz * fz))
  // the machine leans out of the turn, squats when it launches and drops its arm when it lands
  const steer = input.steer / 15
  lean += ((me.drift ? -me.drift * 0.13 : steer * -0.06 * pace) - lean) * ease(9)
  dive += ((me.air > 0.1 ? Math.max(-0.3, Math.min(0.35, me.vy * 0.03)) : boosting ? 0.09 : Math.max(-0.2, Math.min(0.2, me.vy * 0.035))) - dive) * ease(me.air > 0.1 ? 4 : 10)
  squash *= 1 - ease(9); spin += v * dt / 0.36; wobble += dt * (18 + v)
  machine.root.position.set(x, y, z)
  machine.root.rotation.set(0, a, 0)
  machine.root.rotateZ(dive)
  machine.body.rotation.x = -lean; machine.body.position.y = Math.sin(wobble) * 0.006 * Math.min(1, pace) - squash * 0.14
  for (const w of machine.wheels) w.children[0].rotation.z = -spin
  for (const w of machine.front) w.rotation.y += ((-steer * 0.5 + (me.drift ? me.drift * 0.35 : 0)) - w.rotation.y) * ease(14)
  if (machine.arm) { machine.arm.rotation.z += ((me.air > 0.1 ? 0.35 : boosting ? -0.14 : squash * -0.4 + Math.sin(wobble * 0.6) * 0.012) - machine.arm.rotation.z) * ease(10); machine.arm.rotation.y += (-steer * 0.22 - machine.arm.rotation.y) * ease(5) }

  // camera: behind where the kart is going, not where it points, so a slide shows its side
  const aim = wrap(a - (v > 3 ? slip : 0) * look.swing)
  camA = wrap(camA + wrap(aim - camA) * ease(look.lag))
  kick *= 1 - ease(2.6); shake *= 1 - ease(7)
  narrow = cam.aspect < 1 ? 1 : 0
  const back = look.dist * (1 + narrow * 0.12) * (1 + 0.1 * Math.min(1, pace) - (boosting ? 0.1 : 0)), ca = Math.cos(camA), sa = -Math.sin(camA)
  camY += (y - camY) * ease(me.air > 0.1 ? 5 : 14); if (Math.abs(y - camY) > 6) camY = y
  const jolt = look.shake * (shake * 0.32 + (boosting ? 0.018 : 0) + (me.off ? 0.03 : 0)), r = () => (Math.random() - 0.5) * 2 * jolt
  cam.position.set(x - ca * back + r(), camY + look.high + narrow * 0.55 + r(), z - sa * back + r())
  cam.lookAt(x + ca * look.ahead, camY + 0.75 - narrow * 0.35, z + sa * look.ahead)
  cam.rotateZ(lean * -look.lean * 4)
  const fov = look.fov + narrow * 16 + look.fovTop * Math.min(1.2, pace) ** 2 + look.fovBoost * Math.max(kick, boosting ? 0.6 : 0)
  cam.fov += (fov - cam.fov) * ease(6); cam.updateProjectionMatrix()
  clearance.value = back + 1.5

  // dust, sparks and flames
  const bx = x - fx * 0.75, bz = z - fz * 0.75, ground = me.air <= 0, ax = -fz, az = fx
  if (running && ground && v > 5) {
    if (me.drift) for (const s of [-1, 1]) {
      const px = bx + ax * 0.6 * s, pz = bz + az * 0.6 * s
      marks.draw('me' + s, px, y, pz, ax, az)
      if (Math.random() < 0.5) sparkle.add(px, y + 0.15, pz, -me.vx * 0.1 + (Math.random() - 0.5), 0.8, -me.vz * 0.1 + (Math.random() - 0.5), [0.86, 0.86, 0.88], 0.32, 0.5, 0.55, 3.2)
      const l = level(feel, me.charge)
      if (l) for (let i = 0; i < 2; i++) sparkle.add(px, y + 0.12, pz, me.vx * 0.45 + (Math.random() - 0.5) * 6, 1.5 + Math.random() * 3, me.vz * 0.45 + (Math.random() - 0.5) * 6, SPARK[l], 1, 0.12 + l * 0.035, 0.28, 0.6, 12)
    } else { marks.lift('me-1'); marks.lift('me1') }
    if (me.off && Math.random() < 0.7) sparkle.add(bx, y + 0.2, bz, (Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3, [0.45, 0.4, 0.24], 0.6, 0.55, 0.6, 2.4, 3)
  } else { marks.lift('me-1'); marks.lift('me1') }
  if (boosting) for (const s of [-0.28, 0.28]) sparkle.add(bx + ax * s - fx * 0.35, y + 0.75, bz + az * s - fz * 0.35, me.vx * 0.72, 0.4, me.vz * 0.72, Math.random() < 0.5 ? [1, 0.72, 0.2] : [1, 0.36, 0.08], 0.95, 0.42, 0.2, 0.3)
  sparkle.update(dt)

  const rush = running && look.lines > 0 ? Math.max(0, (boosting ? 0.95 : 0) + (pace - 0.82) * 1.6) * look.lines : 0
  ink.clearRect(0, 0, streaks.width, streaks.height)
  if (rush > 0.05) {
    const w = streaks.width, h = streaks.height, cx = w / 2, cy = h * 0.44, R = Math.hypot(w, h) / 2
    ink.strokeStyle = '#fff'
    for (let i = 0; i < 26 * Math.min(1.3, rush); i++) { const t = Math.random() * Math.PI * 2, r0 = R * (0.62 + Math.random() * 0.25), r1 = r0 + R * (0.12 + Math.random() * 0.3); ink.globalAlpha = 0.1 + Math.random() * 0.22 * Math.min(1, rush); ink.lineWidth = 0.6 + Math.random() * 1.6; ink.beginPath(); ink.moveTo(cx + Math.cos(t) * r0, cy + Math.sin(t) * r0); ink.lineTo(cx + Math.cos(t) * r1, cy + Math.sin(t) * r1); ink.stroke() }
    ink.globalAlpha = 1
  }
  if (running) {
    const l = me.drift ? level(feel, me.charge) : 0, c = $('charge')
    c.className = me.drift ? 'on' : ''; c.dataset.level = String(l); (c.firstElementChild as HTMLElement).style.width = `${Math.min(100, (me.charge / feel.charge[2]) * 100)}%`
    $('clock').textContent = clock(ticks); $('lap').textContent = `${Math.max(1, Math.min(course.laps, me.lap + 1))} / ${course.laps} 바퀴`
    $('speed').firstElementChild!.textContent = String(Math.round(v * 3.6))
    motor?.run(Math.min(1.5, pace), me.drift !== 0, boosting, me.air > 0.1)
  }
  attend(x, z, camA - Math.PI / 2)
}

let last = performance.now(), owed = 0, frames = 0, fpsAt = last, fps = 60
const frame = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now; time.value = now / 1000; frames++
  if (now - fpsAt > 1000) { fps = (frames * 1000) / (now - fpsAt); frames = 0; fpsAt = now; if (governor.second(fps)) resize() }
  if (running) { owed += dt; while (owed >= TICK) { owed -= TICK; tick() } }
  draw(running ? owed / TICK : 1, dt)
  renderer.render(scene, cam)
}

$('how').innerHTML = quality.phone ? '저절로 달려요. <b>왼쪽 엄지</b>로 방향, <b>오른쪽을 누른 채</b> 돌면 미끄러지고, 떼면 <b>부스터!</b>' : '방향키나 WASD로 방향, <b>스페이스를 누른 채</b> 돌면 미끄러지고, 떼면 <b>부스터!</b>'
camA = me.a; camY = me.y
draw(1, 0.016)
await ready()
frame(performance.now())
renderer.setAnimationLoop(frame)
go.disabled = false; go.textContent = '달리기'; go.onclick = begin
document.documentElement.dataset.ready = '1'
void sharpen(() => !running || over)
if (query.has('tune')) void import('./tune').then(m => m.tune(feel, look))
if (query.has('qa')) Object.assign(window, { kart: { get me() { return me }, get ticks() { return ticks }, get over() { return over }, get waiting() { return waiting }, get input() { return input }, get tape() { return tape }, play: (t: Input[]) => { replay = t }, sound: () => (motor ??= new Motor()).tap(), begin,
  /** Draws exactly one frame ms later, for films made picture by picture. */
  film: (ms: number) => { renderer.setAnimationLoop(null); frame(last + ms) }, hint: () => pilot(course, feel, me, { line: 0, skill: 1 }), course, feel, look, cam, renderer, state: () => ({ fps, level: governor.level, info: renderer.info.render }) } })
