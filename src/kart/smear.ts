import * as THREE from 'three'
import { LOOK } from './look'

/** Smears the edges of a finished picture away from where the road leads. At 30 pictures a second whatever passes close by jumps a long way between two of them; smeared along its way it reads as motion. The machine and the road ahead stay sharp. */
export class Smear {
  private shot: THREE.FramebufferTexture | null = null
  private size = new THREE.Vector2()
  private material = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { shot: { value: null }, far: { value: 0 } },
    vertexShader: 'varying vec2 at; void main(){ at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 at; uniform sampler2D shot; uniform float far;
      void main(){ vec2 d = at - vec2(.5, .58); float edge = smoothstep(.2, .52, length(vec2(d.x, d.y * .55))); if (edge < .02) discard;
        vec2 s = d * far * edge * .25; vec3 c = texture2D(shot, at).rgb;
        for (int i = 1; i < 5; i++) c += texture2D(shot, at - s * float(i)).rgb;
        gl_FragColor = vec4(c * .2, 1.); }`,
  })
  private stage = new THREE.Scene(); private eye = new THREE.Camera()
  constructor() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    const m = new THREE.Mesh(g, this.material)
    m.frustumCulled = false
    this.stage.add(m)
  }
  /** far: how much of the way to the edge things travel while a picture stands still. */
  draw(renderer: THREE.WebGLRenderer, far: number) {
    if (!LOOK.smear) return
    renderer.getDrawingBufferSize(this.size)
    if (!this.shot || this.shot.image.width !== this.size.x || this.shot.image.height !== this.size.y) { this.shot?.dispose(); this.shot = new THREE.FramebufferTexture(this.size.x, this.size.y); this.shot.minFilter = this.shot.magFilter = THREE.LinearFilter; this.material.uniforms.shot.value = this.shot }
    renderer.copyFramebufferToTexture(this.shot)
    this.material.uniforms.far.value = far * LOOK.smear
    const { autoClear } = renderer
    renderer.autoClear = renderer.info.autoReset = false
    renderer.render(this.stage, this.eye)
    renderer.autoClear = autoClear; renderer.info.autoReset = true
  }
}
