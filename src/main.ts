import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { campus, doorOf, heightAt, stopName, type Pt } from '../shared/campus'
import { cleanNick, COUNTDOWN_MS, course, HUNT_MS, KINDS, MAP, MAX_RUN_MS, REVEAL_R, SENSE_R, type Sealed, type Standing, type Ticket } from '../shared/rules'
import { readTrace, record, Run, Trace, unseal } from '../shared/run'
import { buildCampus } from './buildings'
import { startDiag } from './diag'
import { grassMask, paint, terrain, type Textures } from './ground'
import { ask, bestTrace, keep, newToken, nick, sendKept, token, unsent, signalStart, slot } from './net'
import { Player, Walls } from './player'
import { props } from './props'
import { Governor, quality, settings } from './quality'
import { Ghost, loadRobot, myRobot } from './robots'
import { sounds, soundOn, toggleSound, wake } from './sound'
import { Pictures } from './textures'
import { StopRing, Treasures } from './treasure'
import { clearance, forest, lawn, time } from './trees'
import { $, big, closed, courseLine, due, hush, mmss, modeName, sense, secs, setMe, showBoards, showModes, showResult, toast } from './ui'

const canvas = $<HTMLCanvasElement>('view')
const button = $<HTMLButtonElement>('go')
const reload = (why: string) => {
  $('why').textContent = why
  button.type = 'button'; button.disabled = false; button.textContent = '다시 받기'
  button.onclick = () => location.reload()
}
const renderer = (() => {
  try { return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }) }
  catch (e) { reload('이 브라우저에서는 3D 화면을 그릴 수 없어요. 크롬이나 사파리로 열어 주세요.'); throw e }
})()
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.78
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap

const scene = new THREE.Scene()
const cam = new THREE.PerspectiveCamera(62, 1, 0.12, 2600)
scene.fog = new THREE.Fog(0xb9cde0, 160, 1500)

const SUN = new THREE.Vector3(-0.52, 0.72, 0.46).normalize()
const SKY_TURN = 0.6013 - Math.atan2(SUN.z, SUN.x)
const sun = new THREE.DirectionalLight(0xffedd0, 4.6)
sun.castShadow = true
sun.shadow.mapSize.setScalar(settings.shadow)
const sc = sun.shadow.camera
sc.left = sc.bottom = -settings.reach; sc.right = sc.top = settings.reach; sc.near = 1; sc.far = 420
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.06
scene.add(sun, sun.target)

const manager = new THREE.LoadingManager()
const governor = new Governor(renderer)
const loader = new THREE.TextureLoader(manager)
const pictures = new Pictures(loader), cache = new Map<string, THREE.Texture>()
const tex: Textures = (name, metres, color = true) => {
  const key = `${name}@${metres}`
  let t = cache.get(key)
  if (!t) {
    t = pictures.get(name)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.setScalar(1 / metres)
    t.anisotropy = quality.tier === 'low' ? 2 : 8
    if (color) t.colorSpace = THREE.SRGBColorSpace
    cache.set(key, t)
  }
  return t
}

const resize = () => {
  const w = innerWidth, h = innerHeight
  renderer.setSize(w, h, false)
  cam.aspect = w / h
  cam.fov = w < h ? 74 : 60
  cam.updateProjectionMatrix()
}
addEventListener('resize', resize)
/** The on-screen keyboard covers the page instead of shrinking it, so the menu sits on top of the keyboard. */
const vv = window.visualViewport
vv?.addEventListener('resize', () => {
  const covered = Math.max(0, innerHeight - vv.height - vv.offsetTop), up = covered > 80
  $('menu').classList.toggle('typing', up)
  $('menu').style.setProperty('--kb', `${up ? covered : 0}px`)
  $('menu').style.setProperty('--room', `${vv.height}px`)
  if (up) $('nick').scrollIntoView({ block: 'center' })
})
resize()

/** Downloads come in two rounds, and the second is only known once the first has arrived. */
let round = 0
manager.onProgress = (_, n, all) => { if (button.disabled) button.textContent = `${Math.round((round + n / all) * 50)}%` }
const failed = (e: unknown): never => { reload('게임을 다 받지 못했어요. 신호를 확인하고 다시 받아 주세요.'); throw e }

const foliage = pictures.get('foliage'), sky = pictures.get('sky')
const [mask, hdr, bot] = await Promise.all([
  loader.loadAsync('tex/ground.webp'),
  new HDRLoader(manager).loadAsync('tex/sky.hdr'), loadRobot(manager),
]).catch(failed)
round = 1
sky.mapping = hdr.mapping = THREE.EquirectangularReflectionMapping
sky.colorSpace = THREE.SRGBColorSpace
scene.background = sky
scene.backgroundIntensity = 1.25
scene.environment = hdr
scene.environmentIntensity = 0.42
scene.add(new THREE.HemisphereLight(0xcfdcec, 0x857d63, 1.25))
scene.backgroundRotation.y = scene.environmentRotation.y = SKY_TURN

const trees = forest(tex, foliage), grass = lawn(grassMask(mask.image)), things = props(tex)
scene.add(terrain(tex, mask), paint(), buildCampus(tex, hdr, SKY_TURN), trees.group, grass.mesh, things.group)
const treasures = new Treasures(bot.scene), ring = new StopRing(), mine = myRobot(bot), ghost = new Ghost(bot, scene)
scene.add(treasures.group, ring.mesh, mine.root)

const walls = new Walls(things.piers)
const player = new Player(canvas, $('stick'), walls)

type Play = { id: string; run: Run; trace: Trace; hidden: Sealed; goAt: number; counted: number; stepAt: number; sense: number; warned: boolean }
/** Counts what the player last chose, so an answer to an earlier choice cannot take over the screen. */
let choice = 0
const fastest: Record<string, number> = {}
let play: Play | null = null, code = '', best: Record<string, number> = {}, menuOpen = true
let result: { id: string; view: ReturnType<typeof showResult> } | null = null

const refresh = () => { if (code) showModes(best, begin) }
const openMenu = () => {
  menuOpen = true; play = null; result = null; choice++
  player.locked = true; player.live = false
  ring.set(null); treasures.clear(); ghost.set([]); big('')
  document.exitPointerLock?.()
  $('menu').hidden = false; $('result').hidden = $('hud').hidden = $('tools').hidden = $('stick').hidden = $('hint').hidden = true
  if (code) { $('enter').hidden = true; $('modes').hidden = false }
  refresh(); showBoards()
}
const seenHint = slot('hint')
let hintTimer = 0
const enterWorld = () => {
  menuOpen = false; player.live = true
  $('hint').hidden = !quality.phone || seenHint.get() === 'done'
  clearTimeout(hintTimer)
  hintTimer = window.setTimeout(() => { $('hint').hidden = true }, 7000)
  $('menu').hidden = $('result').hidden = true
  $('hud').hidden = $('tools').hidden = false
  $('stick').hidden = !quality.phone
  if (quality.phone && document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {})
}
const goal = (label: string, main: string) => { $('goal-label').textContent = label; $('goal-main').textContent = main }

/** A page opened before the campus changed can no longer play fairly. */
let stale = false
const outdated = (s: Standing) => {
  if (s.map === MAP) return false
  stale = true; code = ''
  $('enter').hidden = false; $('modes').hidden = true
  reload('새 지도가 나왔어요. 다시 받아 주세요.')
  return true
}

const poll = async () => {
  if (!menuOpen || document.hidden || stale) return
  try { const a = await ask({ t: 'boards' }, 5000); if (a.t === 'boards' && !outdated(a)) { showBoards(a); refresh() } } catch { /* the board keeps its last state until the next poll */ }
}
const flush = () => sendKept(r => {
  best = { ...best, [r.mode]: r.best }
  stock(r.next)
  showBoards(r); refresh()
  if (result?.id === r.run) result.view.done(r)
  else if (r.held) toast(`보관해 둔 ${modeName(r.mode)} 기록은 운영자가 확인한 뒤 순위에 넣어요.`, '', 5000)
  else if (r.saved) toast(`${modeName(r.mode)} 기록이 저장됐어요. 지금 ${r.rank}등`)
}, (id, why) => { if (result?.id === id) result.view.say(why); else toast(why, 'bad', 3500) }).then(failed => {
  if (failed && unsent() && result && !$('result').hidden) result.view.say('신호가 약해서 기록을 이 기기에 보관했어요. 연결되면 저절로 보내요.')
})

/** One unused ticket per mode, refilled by every answer that carries new ones. */
const tickets = new Map<string, Ticket>()
const stock = (next: Ticket[]) => { for (const t of next) tickets.set(t.mode, t) }

const begin = async (mode: string) => {
  wake()
  const mine = ++choice
  if (mode === 'free') {
    enterWorld()
    play = null; result = null
    player.locked = false
    goal('연습', '자유롭게 둘러보세요'); $('clock').textContent = ''; $('extra').textContent = ''; $('sense').hidden = true
    return
  }
  if (closed()) { openMenu(); toast('대회가 끝났어요. 이제 기록은 받지 않아요.', 'bad', 5000); return }
  const ready = tickets.get(mode)
  if (ready) { tickets.delete(mode); return open(ready) }
  toast('출발선으로 가는 중이에요.', '', 9000)
  try {
    const a = await ask({ t: 'start', token: token.get(), mode })
    if (mine !== choice) { if (a.t === 'ticket') stock([a]) } else if (a.t === 'ticket') { toast('준비!', '', 700); open(a) } else if (a.t === 'nope') toast(a.why, 'bad', 3500)
  } catch { if (mine === choice) toast('서버가 붐벼요. 잠시 뒤 다시 눌러 주세요.', 'bad', 3500) }
}

const open = (a: Ticket) => {
  enterWorld(); treasures.clear(); result = null
  const hunt = a.mode === 'hunt', run = new Run(a.mode), start = run.stops[0]
  play = { id: a.run, run, trace: new Trace(start), hidden: a.hidden, goAt: performance.now() + COUNTDOWN_MS, counted: 99, stepAt: 0, sense: 0, warned: false }
  player.place(start[0], start[1], hunt ? [start[0] + 30, start[1] - 14] : outward(...start))
  player.locked = true
  const { goAt } = play
  setTimeout(() => void signalStart(a.run, goAt), COUNTDOWN_MS + 1500 + Math.random() * 6000)
  $('sense').hidden = !hunt; sense(0)
  $('extra').textContent = hunt ? '0점' : ''
  ghost.set(hunt ? [] : readTrace(bestTrace(a.mode).get(), start))
  if (hunt) { ring.set(null); goal('3분', '숨은 톱니를 찾으세요') } else { nextGoal(); goal(modeName(a.mode), courseLine(stopsOf(a.mode))) }
}

const stopsOf = (mode: string) => course(mode)?.stops ?? []
const nextGoal = () => {
  if (!play) return
  const stops = stopsOf(play.run.mode), i = play.run.next
  goal(i < stops.length - 1 ? `경유 ${i}/${stops.length - 1}` : '마지막', `${stopName(stops[i])}으로!`)
  ring.set(doorOf(stops[i]))
}

const sample = (now: number) => {
  const p = play!, hunt = p.run.mode === 'hunt', t = hunt ? Math.min(HUNT_MS, now - p.goAt) : now - p.goAt
  p.stepAt = now
  if (t >= MAX_RUN_MS) { openMenu(); toast('10분이 지나서 이 판은 끝났어요. 기록에는 들어가지 않아요.', 'bad', 6000); return }
  if (t >= MAX_RUN_MS - 60_000 && !p.warned) { p.warned = true; toast('한 판은 10분까지예요. 1분 남았어요.', 'bad', 4000) }
  if (hunt) {
    const near = unseal(p.id, p.hidden, player.pos.x, player.pos.z, SENSE_R).filter(i => !p.run.has(i.id))
    p.run.items = near
    let d = Infinity
    for (const i of near) { const e = Math.hypot(i.x - player.pos.x, i.z - player.pos.z); d = Math.min(d, e); if (e < REVEAL_R) treasures.add(i) }
    const level = d > SENSE_R ? 0 : Math.ceil(5 * (1 - d / SENSE_R))
    if (level !== p.sense) { if (level > p.sense) sounds.sense(level); p.sense = level; sense(level) }
  }
  for (const e of record(p.run, p.trace, t, player.pos.x, player.pos.z)) {
    if (e.t === 'pass') {
      const stops = stopsOf(p.run.mode)
      sounds.stop()
      if (e.i < stops.length - 1) { toast(`${stopName(stops[e.i])} 통과 ${secs(e.ms)}`); nextGoal() }
    } else if (e.t === 'got') {
      treasures.take(e.item.id); sounds.pick(e.item.kind)
      toast(`${KINDS[e.item.kind].name} +${KINDS[e.item.kind].points}`, 'gold', 1200)
      $('extra').textContent = `${p.run.score}점 · ${p.run.found}개`
    } else if (e.t === 'done') return finish(p)
    else { player.pos.x = p.run.x; player.pos.z = p.run.z }
  }
}

const finish = (p: Play) => {
  const { mode, ms, score, found } = p.run
  sounds.finish(); hush()
  play = null; player.locked = true; player.live = false; ring.set(null); ghost.set([]); $('hint').hidden = true; document.exitPointerLock?.()
  if (mode !== 'hunt' && ms < Math.min(best[mode] ?? Infinity, fastest[mode] ?? Infinity)) { fastest[mode] = ms; bestTrace(mode).set(p.trace.text) }
  $('hud').hidden = $('tools').hidden = $('stick').hidden = true
  result = { id: p.id, view: showResult({ mode, ms, score, found }, code, () => begin(mode), openMenu) }
  keep({ run: p.id, trace: p.trace.text, mode, worth: mode === 'hunt' ? score : -ms })
  void flush()
}

/** Start runs with the building behind the runner, so nobody begins facing a wall. */
const outward = (x: number, z: number): Pt => {
  let far: Pt = [x, z + 10], open = -1
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    let d = 2
    while (d < 45 && !walls.inside(x + Math.cos(a) * d, z + Math.sin(a) * d)) d += 1.5
    if (d > open + 2) { open = d; far = [x + Math.cos(a) * d, z + Math.sin(a) * d] }
  }
  return far
}

$('enter').addEventListener('submit', e => {
  e.preventDefault(); wake()
  const n = cleanNick($<HTMLInputElement>('nick').value)
  $('why').textContent = n.ok ? '' : n.why
  if (!n.ok) return
  button.disabled = true; button.textContent = '연결 중'
  if (!token.get()) token.set(newToken())
  ask({ t: 'join', nick: n.nick, token: token.get() }).then(a => {
    if (a.t === 'nope') $('why').textContent = a.why
    if (a.t !== 'welcome' || outdated(a)) return
    token.set(a.token); nick.set(a.nick); code = a.code; best = a.best; stock(a.next)
    setMe(a.nick)
    $('mycode').replaceChildren(`${a.nick}님의 상품 확인 코드 `, Object.assign(document.createElement('b'), { textContent: code }), ' 나만 볼 수 있어요. 적어 두세요.'); $('mycode').hidden = false
    showBoards(a); openMenu(); void flush()
  }).catch(() => { $('why').textContent = '점수 서버가 붐벼요. 잠시 뒤 다시 눌러 주세요.' }).finally(() => { if (!stale) { button.disabled = false; button.textContent = '들어가기' } })
})
/** Acts on touch-down: browsers make no click for a second finger while the first one is on the stick. */
const press = (id: string, act: () => void) => {
  $(id).addEventListener('touchstart', e => { e.preventDefault(); act() }, { passive: false })
  $(id).addEventListener('click', act)
}
const switchView = () => {
  player.firstPerson = !player.firstPerson
  eyeLabel()
  toast(player.firstPerson ? '1인칭으로 바꿨어요' : '3인칭으로 바꿨어요', '', 900)
}
const eyeLabel = () => { $('eye').textContent = `${player.firstPerson ? '3인칭 보기' : '1인칭 보기'}${quality.phone ? '' : ' (V)'}` }
eyeLabel()
press('quit', () => openMenu())
press('eye', switchView)
window.addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat && player.live) switchView() })
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) toast('마우스를 움직여 둘러봐요. V는 시점 바꾸기, Esc는 마우스 풀기', '', 3000) })
player.onTurned = () => { if (!$('hint').hidden) { $('hint').hidden = true; seenHint.set('done') } }
const muteLabel = () => { $('mute').textContent = soundOn() ? '소리 끄기' : '소리 켜기' }
press('mute', () => { toggleSound(); muteLabel() })
muteLabel()
$<HTMLInputElement>('nick').value = nick.get()
setInterval(poll, 15_000 + Math.random() * 5000)
setInterval(() => { if (unsent()) void flush() }, 12_000)
addEventListener('online', () => void flush())
setInterval(due, 20_000)

let last = performance.now(), stride = 0, frames = 0, fpsAt = last, fps = 60
const frame = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  time.value = now / 1000
  frames++
  if (now - fpsAt > 1000) {
    fps = (frames * 1000) / (now - fpsAt); frames = 0; fpsAt = now
    if (governor.second(fps)) resize()
  }
  if (play) {
    const t = now - play.goAt, n = Math.ceil(-t / 1000)
    if (t < 0) { if (n !== play.counted) { play.counted = n; big(String(n)); sounds.count(false) } }
    else if (play.counted !== 0) { play.counted = 0; player.locked = false; big('출발!'); sounds.count(true); setTimeout(() => big(''), 700); if (play.run.mode !== 'hunt') nextGoal() }
    const hunt = play.run.mode === 'hunt', shown = hunt ? Math.max(0, HUNT_MS - Math.max(0, t)) : Math.max(0, t)
    $('clock').textContent = hunt ? mmss(shown) : (shown / 1000).toFixed(1)
  }
  const wasX = player.pos.x, wasZ = player.pos.z
  if (!menuOpen) player.update(dt)
  const v = Math.hypot(player.pos.x - wasX, player.pos.z - wasZ) / Math.max(dt, 1e-3)
  if (v > 2 && (stride += v * dt) > 2.4) { stride = 0; sounds.step() }
  if (play && now >= play.goAt) { ghost.update(now - play.goAt, dt); if (now - play.stepAt >= 100) sample(now) }

  mine.root.visible = !menuOpen && !player.firstPerson
  mine.pose(player.pos.x, player.pos.y, player.pos.z, player.facing, v, dt)
  treasures.update(time.value, dt); ring.update(player.pos.x, player.pos.z, time.value);

  let fx = player.pos.x, fz = player.pos.z
  if (menuOpen) {
    const a = 2.76 + Math.sin(now / 16000) * 0.1, wide = innerWidth > innerHeight
    const cx = campus.gate[0] + Math.cos(a) * 32, cz = campus.gate[1] + Math.sin(a) * 32, ground = heightAt(...campus.gate)
    cam.position.set(cx, Math.max(ground, heightAt(cx, cz)) + 2.6, cz)
    const aside = wide ? 8 : 0
    cam.lookAt(campus.gate[0] - Math.sin(a) * aside, ground + (wide ? 5 : -7), campus.gate[1] + Math.cos(a) * aside)
    fx = campus.gate[0]; fz = campus.gate[1]
    clearance.value = 0
  } else { player.camera(cam); clearance.value = player.firstPerson ? 1.5 : cam.position.distanceTo(player.pos) + 2.5 }
  trees.update(fx, fz); grass.update(cam.position.x - Math.sin(player.yaw) * 6, cam.position.z - Math.cos(player.yaw) * 6)
  const texel = (settings.reach * 2) / settings.shadow
  const sx = Math.round((fx - Math.sin(player.yaw) * settings.reach * 0.35) / texel) * texel, sz = Math.round((fz - Math.cos(player.yaw) * settings.reach * 0.35) / texel) * texel
  sun.target.position.set(sx, heightAt(sx, sz), sz); sun.position.copy(SUN).multiplyScalar(200).add(sun.target.position)
  renderer.render(scene, cam)
}

openMenu()
sun.position.copy(SUN)
/** Shaders are built while the button still says so; a lost graphics context must not leave the player waiting for it. */
await Promise.race([renderer.compileAsync(scene, cam), new Promise(r => setTimeout(r, 4000))])
await pictures.ready().catch(failed)
frame(performance.now())
button.disabled = false
button.textContent = '들어가기'
void poll()
renderer.setAnimationLoop(frame)
void pictures.sharpen(['asphalt_c', 'tile_c', 'foliage', 'grass_c', 'sky'], () => !play)
if (new URLSearchParams(location.search).has('diag')) startDiag(() => `시점 ${player.yaw.toFixed(2)} / ${player.pitch.toFixed(2)}  위치 ${player.pos.x.toFixed(0)},${player.pos.z.toFixed(0)}  초당 ${fps.toFixed(0)}장  품질 단계 ${governor.level}`)
if (new URLSearchParams(location.search).has('qa')) Object.assign(window, { qa: { heightAt, player, renderer, cam, scene, state: () => ({ play, fps, ratio: renderer.getPixelRatio(), level: governor.level, menuOpen, info: renderer.info.render }) } })
