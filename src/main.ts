import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { campus, doorOf, stopName, type Pt } from '../shared/campus'
import { cleanNick, KINDS, type FromServer } from '../shared/rules'
import { buildCampus } from './buildings'
import { grassMask, paint, terrain, type Textures } from './ground'
import { fetchBoards, Net, saved } from './net'
import { Player, Walls } from './player'
import { props } from './props'
import { Governor, quality, settings } from './quality'
import { Crowd, loadRobot, myRobot } from './robots'
import { sounds, soundOn, toggleSound, wake } from './sound'
import { StopRing, Treasures } from './treasure'
import { clearance, forest, lawn, time } from './trees'
import { $, big, courseLine, due, modeName, sense, secs, setMe, showBoards, showModes, showResult, toast } from './ui'

const canvas = $<HTMLCanvasElement>('view')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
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
const cache = new Map<string, THREE.Texture>()
const tex: Textures = (name, metres, color = true) => {
  const key = `${name}@${metres}`
  let t = cache.get(key)
  if (!t) {
    t = loader.load(`tex/${name}.webp`)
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
resize()

const button = $<HTMLButtonElement>('go')
manager.onProgress = (_, n, all) => { if (button.disabled) button.textContent = `${Math.round((n / all) * 100)}%` }

const [mask, foliage, sky, hdr, bot] = await Promise.all([
  loader.loadAsync('tex/ground.webp'), loader.loadAsync('tex/foliage.webp'), loader.loadAsync('tex/sky.webp'),
  new HDRLoader(manager).loadAsync('tex/sky.hdr'), loadRobot(manager),
])
sky.mapping = hdr.mapping = THREE.EquirectangularReflectionMapping
sky.colorSpace = THREE.SRGBColorSpace
scene.background = sky
scene.backgroundIntensity = 1.25
scene.environment = hdr
scene.environmentIntensity = 0.42
scene.add(new THREE.HemisphereLight(0xc4d8f0, 0x6f6a4c, 0.85))
scene.backgroundRotation.y = scene.environmentRotation.y = SKY_TURN

const trees = forest(tex, foliage), grass = lawn(grassMask(mask.image)), things = props(tex)
scene.add(terrain(tex, mask), paint(), buildCampus(tex, hdr, SKY_TURN), trees.group, grass.mesh, things.group)
const treasures = new Treasures(bot.scene), ring = new StopRing(), crowd = new Crowd(bot), mine = myRobot(bot)
scene.add(treasures.group, ring.mesh, crowd.group, mine.root)

const walls = new Walls(things.piers)
const player = new Player(canvas, $('stick'), walls)
const net = new Net()

type Play = { mode: string; goAt: number; stops: string[]; next: number; score: number; found: number; ms: number; counted: number }
let play: Play | null = null, joined = false, code = '', best: Record<string, number> = {}, menuOpen = true, senseLevel = 0

const openMenu = () => {
  menuOpen = true; play = null
  player.locked = true
  ring.set(null); treasures.clear(); big('')
  document.exitPointerLock?.()
  $('menu').hidden = false; $('result').hidden = $('hud').hidden = $('tools').hidden = $('stick').hidden = true
  if (joined) { $('enter').hidden = true; $('modes').hidden = false; showModes(best, begin) }
  showBoards()
}
const enterWorld = () => {
  menuOpen = false
  $('menu').hidden = $('result').hidden = true
  $('hud').hidden = $('tools').hidden = false
  $('stick').hidden = !quality.phone
  if (quality.phone && document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {})
}
const goal = (label: string, main: string) => { $('goal-label').textContent = label; $('goal-main').textContent = main }

const begin = (mode: string) => {
  wake()
  if (mode !== 'free') return net.up ? net.send({ t: 'start', mode }) : toast('서버에 다시 연결하는 중이에요.', 'bad')
  net.send({ t: 'quit' })
  enterWorld()
  play = null
  player.locked = false
  goal('연습', '자유롭게 둘러보세요'); $('clock').textContent = ''; $('extra').textContent = ''; $('sense').hidden = true
}

const nextGoal = () => {
  if (!play) return
  const left = play.stops.length - 1 - play.next
  goal(left ? `경유 ${play.next}/${play.stops.length - 1}` : '마지막', `${stopName(play.stops[play.next])}으로!`)
  ring.set(doorOf(play.stops[play.next]))
}

net.onLink = up => { if (joined && !up) toast('연결이 끊겼어요. 다시 잇는 중이에요.', 'bad', 6000) }
net.onMessage = (m: FromServer) => {
  switch (m.t) {
    case 'welcome': {
      const again = joined
      joined = true; saved.token = m.token; saved.nick = m.nick; code = m.code; best = m.best
      setMe(m.nick, m.now); crowd.clear()
      $('mycode').replaceChildren(`${m.nick}님의 상품 확인 코드 `, Object.assign(document.createElement('b'), { textContent: code }), ' 나만 볼 수 있어요. 적어 두세요.'); $('mycode').hidden = false
      showBoards(m.boards, m.now >= m.deadline)
      if (!again || play) { if (play) toast('연결이 끊겨 이번 판은 취소됐어요.', 'bad', 3500); openMenu() } else toast('다시 연결됐어요.')
      return
    }
    case 'nope':
      if (joined) return toast(m.why, 'bad', 3500)
      net.drop(); $('why').textContent = m.why; button.disabled = false; button.textContent = '들어가기'
      return
    case 'begin': {
      enterWorld(); treasures.clear()
      const hunt = m.mode === 'hunt'
      play = { mode: m.mode, goAt: performance.now() + m.wait, stops: m.stops, next: 1, score: 0, found: 0, ms: m.ms, counted: 99 }
      const face: Pt = hunt ? [m.x + 30, m.z - 14] : outward(m.x, m.z)
      player.place(m.x, m.z, face)
      player.locked = true
      $('sense').hidden = !hunt; sense(0); senseLevel = 0
      $('extra').textContent = hunt ? '0점' : ''
      if (hunt) { ring.set(null); goal('3분', '숨은 톱니를 찾으세요') } else { nextGoal(); goal(modeName(m.mode), courseLine(m.stops)) }
      return
    }
    case 'snap': player.pos.x = m.x; player.pos.z = m.z; return
    case 'cp':
      if (!play) return
      sounds.stop(); toast(`${stopName(play.stops[m.i])} 통과 ${secs(m.ms)}초`)
      play.next = m.i + 1
      if (play.next < play.stops.length) nextGoal()
      return
    case 'near': m.items.forEach(i => treasures.add(i)); return
    case 'got':
      if (!play) return
      treasures.take(m.id); sounds.pick(m.kind); play.score = m.score; play.found = m.found
      toast(`${KINDS[m.kind].name} +${KINDS[m.kind].points}`, 'gold', 1200)
      $('extra').textContent = `${m.score}점 · ${m.found}개`
      return
    case 'sense': if (m.v > senseLevel) sounds.sense(m.v); senseLevel = m.v; sense(m.v); return
    case 'end':
      sounds.finish()
      play = null; player.locked = true; ring.set(null); document.exitPointerLock?.()
      best = { ...best, [m.mode]: m.best }
      $('hud').hidden = $('tools').hidden = $('stick').hidden = true
      showResult(m, code, () => begin(m.mode), openMenu)
      return
    case 'boards': showBoards(m.boards, m.closed); if (menuOpen && joined) showModes(best, begin); return
    case 'who': crowd.names.set(m.id, m.nick); return
    case 'crowd': crowd.feed(m.list, performance.now()); return
    case 'pong': return
  }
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
  net.join(n.nick)
})
$('quit').onclick = () => { net.send({ t: 'quit' }); openMenu() }
$('eye').onclick = () => { player.firstPerson = !player.firstPerson; $('eye').textContent = player.firstPerson ? '3인칭' : '1인칭' }
const muteLabel = () => { $('mute').textContent = soundOn() ? '소리 끔' : '소리 켬' }
$('mute').onclick = () => { toggleSound(); muteLabel() }
muteLabel()
$<HTMLInputElement>('nick').value = saved.nick
showBoards()
fetchBoards().then(b => showBoards(b.boards, b.closed)).catch(() => { $('why').textContent = '점수 서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.' })
setInterval(due, 20_000)

let last = performance.now(), sentAt = 0, stride = 0, frames = 0, fpsAt = last, fps = 60
const orbit = campus.buildings.find(b => b.code === 'R1')!.door!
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
    else if (play.counted !== 0) { play.counted = 0; player.locked = false; big('출발!'); sounds.count(true); setTimeout(() => big(''), 700); if (play.mode !== 'hunt') nextGoal() }
    const shown = play.ms ? Math.max(0, play.ms - Math.max(0, t)) : Math.max(0, t)
    $('clock').textContent = play.ms ? `${Math.floor(shown / 60000)}:${String(Math.ceil((shown % 60000) / 1000) % 60).padStart(2, '0')}` : (shown / 1000).toFixed(1)
  }
  const wasX = player.pos.x, wasZ = player.pos.z
  if (!menuOpen) player.update(dt)
  const v = Math.hypot(player.pos.x - wasX, player.pos.z - wasZ) / Math.max(dt, 1e-3)
  if (v > 2 && (stride += v * dt) > 2.4) { stride = 0; sounds.step() }
  if (now - sentAt >= 100 && !menuOpen && !(play && now < play.goAt)) { sentAt = now; net.send({ t: 'p', x: player.pos.x, z: player.pos.z, r: player.facing }) }

  mine.root.visible = !menuOpen && !player.firstPerson
  mine.pose(player.pos.x, player.pos.y, player.pos.z, player.facing, v, dt)
  crowd.update(dt); treasures.update(time.value, dt); ring.update(player.pos.x, player.pos.z, time.value); things.move(time.value)

  let fx = player.pos.x, fz = player.pos.z
  if (menuOpen) {
    const a = 3.02 + Math.sin(now / 16000) * 0.16
    cam.position.set(orbit[0] + Math.cos(a) * 33, 9.5, orbit[1] + Math.sin(a) * 33)
    cam.lookAt(orbit[0] + (innerWidth > 800 ? 4 : 12), innerWidth > innerHeight ? 8 : 2, orbit[1] + (innerWidth > 800 ? -9 : 0))
    fx = orbit[0] - 14; fz = orbit[1]
    clearance.value = 0
  } else { player.camera(cam); clearance.value = player.firstPerson ? 1.5 : cam.position.distanceTo(player.pos) + 2.5 }
  trees.update(fx, fz); grass.update(cam.position.x - Math.sin(player.yaw) * 6, cam.position.z - Math.cos(player.yaw) * 6)
  const texel = (settings.reach * 2) / settings.shadow
  const sx = Math.round((fx - Math.sin(player.yaw) * settings.reach * 0.35) / texel) * texel, sz = Math.round((fz - Math.cos(player.yaw) * settings.reach * 0.35) / texel) * texel
  sun.target.position.set(sx, 0, sz); sun.position.copy(SUN).multiplyScalar(200).add(sun.target.position)
  renderer.render(scene, cam)
}

button.disabled = false
button.textContent = '들어가기'
openMenu()
renderer.setAnimationLoop(frame)
if (new URLSearchParams(location.search).has('qa')) Object.assign(window, { qa: { player, renderer, cam, scene, net, state: () => ({ play, fps, ratio: renderer.getPixelRatio(), level: governor.level, joined, menuOpen, info: renderer.info.render }) } })
