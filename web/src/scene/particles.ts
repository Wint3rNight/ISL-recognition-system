// The particles' renderer: glowing dots in the dark, soft puffs of mist in the sky. Two sets of positions are on the
// GPU at once, the shape the particles are leaving and the one they're heading for, and the vertex shader mixes them.

import { compileProgram } from './gl'
import { N, SEED } from './shapes'

export const TANH = Math.tan((16 * Math.PI) / 180)
export const CAMZ = 10

const P_VERT = `
attribute vec3 aFrom, aTo, aCF, aCT;
attribute vec4 aSeed;
uniform vec4 uXF, uXT;
uniform float uMix, uTime, uBurst, uWind, uPx, uAspect, uCalm, uMist, uShadow;
uniform vec2 uMouse;
varying vec3 vCol;
varying float vSeed;
void main() {
  vec3 a = vec3(uXF.xy, 0.) + aFrom * uXF.z;
  vec3 b = vec3(uXT.xy, 0.) + aTo * uXT.z;
  // particles leave one at a time, so a change of shape looks like a flock moving
  float m = clamp(uMix * 1.3 - aSeed.w * .3, 0., 1.);
  m = m * m * (3. - 2. * m);
  vec3 p = mix(a, b, m);
  float S = mix(uXF.z, uXT.z, m);
  vec3 n = vec3(sin(aSeed.x * 6.283 + uTime * .7), cos(aSeed.y * 6.283 + uTime * .6), sin(aSeed.z * 6.283 + uTime * .5));
  p += n * sin(m * 3.14159) * S * .55 * uCalm;
  p += n * S * .008 * uCalm;
  p += normalize(aSeed.xyz - .5 + 1e-4) * uBurst * S * (.5 + aSeed.w) * uCalm;
  // the cursor is wind: particles near it are pushed aside and swirl, then drift back
  vec2 d = p.xy - uMouse;
  float f = exp(-dot(d, d) / (S * S * .12 + 1e-4)) * uCalm;
  p.xy += normalize(d + 1e-5) * f * S * (.12 + uWind * .35) + vec2(-d.y, d.x) * f * .6;
  // the shadow pass sits a little lower and spreads wider, like the shade under a cloud
  p.xy += vec2(.015, -.04) * S * uShadow;
  float z = ${CAMZ.toFixed(1)} - p.z;
  gl_Position = vec4(p.x / (z * ${TANH.toFixed(5)} * uAspect), p.y / (z * ${TANH.toFixed(5)}), 0., 1.);
  gl_PointSize = uPx * (.55 + aSeed.w * .9) * ${CAMZ.toFixed(1)} / z * mix(1., 2.5, uMist) * (1. + uShadow * .9);
  vCol = mix(aCF, aCT, m) * (.8 + .2 * sin(uTime * 2.3 + aSeed.x * 40.));
  vSeed = aSeed.z;
}`

// highp here too: a uniform used by both shaders must have the same precision in each, or the program won't link
const P_FRAG = `
precision highp float;
uniform float uGain, uMist, uTint, uShadow, uFade;
uniform vec3 uLit, uShade;
varying vec3 vCol;
varying float vSeed;
void main() {
  vec2 d = gl_PointCoord - .5;
  float r = dot(d, d) * 4.;
  if (r > 1.) discard;
  if (uShadow > .5) {
    // a faint darker haze under the mist, so a white hand stands out from a pale sky
    float s = exp(-r * 2.) * .07 * uMist * uFade;
    gl_FragColor = vec4(uShade * .62 * s, s);
    return;
  }
  vec3 glow = vCol * exp(-r * 3.2) * uGain;
  // as mist each dot is a soft puff: white in the middle, the sky's shadow colour at the edge
  vec3 puff = mix(uShade, uLit, smoothstep(1., .45, r) * (.8 + vSeed * .2));
  puff = mix(puff, puff * vCol * 1.15, uTint);
  float a = exp(-r * 2.6) * .5;
  gl_FragColor = vec4(mix(glow, puff * a, uMist), a * uMist) * uFade;
}`

export interface Slot {
  key: string
  aspect: number
  version: number
  filledAt: number
  pos: Float32Array
  col: Float32Array
  posBuf: WebGLBuffer | null
  colBuf: WebGLBuffer | null
}

export interface DrawState {
  xf: [number, number, number, number]
  xt: [number, number, number, number]
  mix: number
  time: number
  burst: number
  wind: number
  mouse: Float32Array
  gain: number
  tint: number
  mist: number
  fade: number
  lit: number[]
  shade: number[]
  calm: number
}

const ATTRIBUTES = ['aFrom', 'aTo', 'aCF', 'aCT', 'aSeed'] as const
const UNIFORMS = ['uXF', 'uXT', 'uMix', 'uTime', 'uBurst', 'uWind', 'uPx', 'uAspect', 'uCalm', 'uMist', 'uShadow', 'uMouse', 'uGain', 'uTint', 'uLit', 'uShade', 'uFade'] as const

export class Particles {
  private gl: WebGLRenderingContext
  private attr: Record<(typeof ATTRIBUTES)[number], number>
  private u: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>
  private seedBuf: WebGLBuffer | null
  dpr = 1

  private canvas: HTMLCanvasElement

  private constructor(canvas: HTMLCanvasElement, gl: WebGLRenderingContext, program: WebGLProgram) {
    this.canvas = canvas
    this.gl = gl
    gl.useProgram(program)
    this.attr = Object.fromEntries(ATTRIBUTES.map((n) => [n, gl.getAttribLocation(program, n)])) as Particles['attr']
    for (const n of ATTRIBUTES) gl.enableVertexAttribArray(this.attr[n])
    this.u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) as Particles['u']
    this.seedBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.seedBuf)
    gl.bufferData(gl.ARRAY_BUFFER, SEED, gl.STATIC_DRAW)
    // glowing dots add light (alpha 0); mist puffs cover what's behind them
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
  }

  static create(canvas: HTMLCanvasElement): Particles | null {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, powerPreference: 'high-performance' })
    if (!gl) return null
    const program = compileProgram(gl, P_VERT, P_FRAG)
    return program ? new Particles(canvas, gl, program) : null
  }

  makeSlot(): Slot {
    const gl = this.gl
    const posBuf = gl.createBuffer()
    const colBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf)
    gl.bufferData(gl.ARRAY_BUFFER, N * 12, gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf)
    gl.bufferData(gl.ARRAY_BUFFER, N * 12, gl.DYNAMIC_DRAW)
    return { key: '', aspect: 0, version: -1, filledAt: -1, pos: new Float32Array(N * 3), col: new Float32Array(N * 3), posBuf, colBuf }
  }

  upload(slot: Slot): void {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.posBuf)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, slot.pos)
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.colBuf)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, slot.col)
  }

  resize(): void {
    this.dpr = Math.min(devicePixelRatio || 1, 2)
    this.canvas.width = Math.round(innerWidth * this.dpr)
    this.canvas.height = Math.round(innerHeight * this.dpr)
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height)
  }

  draw(from: Slot, to: Slot, st: DrawState): void {
    const { gl, u, attr } = this
    const bind = (name: (typeof ATTRIBUTES)[number], buf: WebGLBuffer | null) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.vertexAttribPointer(attr[name], name === 'aSeed' ? 4 : 3, gl.FLOAT, false, 0, 0)
    }
    bind('aFrom', from.posBuf)
    bind('aTo', to.posBuf)
    bind('aCF', from.colBuf)
    bind('aCT', to.colBuf)
    bind('aSeed', this.seedBuf)
    gl.uniform4fv(u.uXF, st.xf)
    gl.uniform4fv(u.uXT, st.xt)
    gl.uniform1f(u.uMix, st.mix)
    gl.uniform1f(u.uTime, st.time)
    gl.uniform1f(u.uBurst, st.burst)
    gl.uniform1f(u.uWind, st.wind)
    gl.uniform1f(u.uPx, 3.0 * this.dpr)
    gl.uniform1f(u.uAspect, innerWidth / innerHeight)
    gl.uniform1f(u.uCalm, st.calm)
    gl.uniform1f(u.uMist, st.mist)
    gl.uniform2fv(u.uMouse, st.mouse)
    gl.uniform1f(u.uGain, st.gain)
    gl.uniform1f(u.uTint, st.tint)
    gl.uniform1f(u.uFade, st.fade)
    gl.uniform3fv(u.uLit, st.lit)
    gl.uniform3fv(u.uShade, st.shade)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (st.fade < 0.002) return
    // as mist, first a soft shadow, then the puffs on top of it
    if (st.mist > 0.02) {
      gl.uniform1f(u.uShadow, 1)
      gl.drawArrays(gl.POINTS, 0, N)
    }
    gl.uniform1f(u.uShadow, 0)
    gl.drawArrays(gl.POINTS, 0, N)
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
