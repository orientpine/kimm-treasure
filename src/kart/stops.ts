import * as THREE from 'three'
import { heightAt } from '../../shared/campus'
import { STOPS } from '../../shared/course'

/** The colour of wherever to go next, on the campus and on the screen: nothing else in the game has it. */
export const MARK = '#ff2fd0'
/** Metres: well above every roof, so its top shows from behind them. */
const HIGH = 130

/** Light over the next stop: a tall beam to find it from afar, and a faint curtain where it counts as passed. */
export const stops = (time: { value: number }) => {
  const group = new THREE.Group(), fade = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!, f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = f; g.fillRect(0, 0, 4, 64); return new THREE.CanvasTexture(c) })()
  const light = new THREE.MeshBasicMaterial({ color: MARK, map: fade, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
  // one upright strip that always faces the viewer, shaded like a round beam: white in the middle, dark at the rim, so it stands out by brightness alone too
  const strip = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0), foot = { value: new THREE.Vector3() }
  const mark = { value: new THREE.Color(MARK) }
  // drawn twice: as it is, and fainter where trees or houses are in front, there only above the horizon so it never covers the road
  const beam = [false, true].map(behind => { const m = new THREE.Mesh(strip, new THREE.ShaderMaterial({
    uniforms: { time, foot, mark }, defines: behind ? { BEHIND: '' } : {}, depthFunc: behind ? THREE.GreaterDepth : THREE.LessEqualDepth, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform vec3 foot; varying vec2 v; varying float far;
      void main() {
        vec2 d = cameraPosition.xz - foot.xz; float l = max(length(d), .01);
        far = smoothstep(16., 75., l); v = vec2(position.x, position.y);
        vec2 side = vec2(-d.y, d.x) / l * position.x * max(2.2, l * .028);
        gl_Position = projectionMatrix * viewMatrix * vec4(foot.x + side.x, foot.y - 3. + position.y * ${HIGH.toFixed(1)}, foot.z + side.y, 1.);
      }`,
    fragmentShader: `uniform float time; uniform vec3 mark; varying vec2 v; varying float far;
      void main() {
        float a = abs(v.x), rise = .5 + .5 * sin(v.y * 34. - time * 2.4);
        vec3 c = mix(mark, vec3(1.), (1. - smoothstep(.1, .34, a)) * (.75 + .25 * rise));
        c = mix(c, vec3(.03, .01, .06), smoothstep(.74, .84, a) * .8);
        gl_FragColor = vec4(c, mix(.1, .94, far) * (.8 + .2 * rise) * (1. - smoothstep(.92, 1., a)) * (1. - smoothstep(.72, 1., v.y)));
        #ifdef BEHIND
        gl_FragColor.a *= .62 * smoothstep(5., 12., v.y * ${HIGH.toFixed(1)});
        #endif
        #include <colorspace_fragment>
      }`,
  })); m.frustumCulled = false; group.add(m); return m })
  const all = STOPS.map(({ at, r }) => {
    const n = 48, pos: number[] = [], uv: number[] = [], idx: number[] = []
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, x = at[0] + Math.cos(a) * r, z = at[1] + Math.sin(a) * r, y = heightAt(x, z); pos.push(x, y - 0.2, z, x, y + 3.4, z); uv.push(0, 0, 0, 1); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
    const g = new THREE.BufferGeometry().setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    const m = new THREE.Mesh(g, light); m.visible = false; group.add(m)
    return m
  })
  return {
    group,
    show: (next: number) => {
      all.forEach((m, i) => { m.visible = i === next })
      const s = STOPS[next]; for (const b of beam) b.visible = !!s
      if (s) foot.value.set(s.at[0], heightAt(...s.at), s.at[1])
    },
  }
}
