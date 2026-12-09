// The sky: a gradient, a soft light, drifting mist the cursor wipes clear, fog for going through cloud, and dust in
// the dark. One full-screen triangle, drawn at about half resolution because it's soft anyway.

import { compileProgram } from './gl'
import type { Scene } from './scenes'

const SKY_FRAG = `
precision highp float;
uniform vec2 uRes, uFlow;
uniform float uTime, uCloud, uFog, uDust;
uniform vec3 uTop, uHorizon, uLit, uShade, uGlowCol, uGlow;
uniform sampler2D uTrail;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0., a = .5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= .5; }
  return v;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = uTime;
  vec3 col = mix(uHorizon, uTop, smoothstep(0., 1., pow(uv.y, .85)));
  vec2 gp = vec2(uGlow.x * aspect, uGlow.y);
  float gd = length(p - gp);
  col += uGlowCol * (exp(-gd * 2.4) * .32 + exp(-gd * 9.) * .3) * uGlow.z;
  if (uDust > .01) {
    float h = hash(floor(gl_FragCoord.xy + vec2(uFlow.x, -uFlow.y) * uRes.y * .25));
    col += step(.9972, h) * (.5 + .5 * sin(t * 1.7 + h * 80.)) * uDust * .8;
  }
  vec2 q = vec2(p.x * 1.25, p.y * 2.3) + uFlow;
  float drift = t * .6;
  vec2 fl = vec2(-drift * .05, drift * .012);
  float n1 = fbm(q * .8 + vec2(drift * .03, 0.));
  float n2 = fbm(q * 1.6 + fl + n1 * .5);
  float low = 1. - smoothstep(.02, .6, uv.y);
  float bank = smoothstep(.44, .7, n2 + low * .6) * (low * .9 + .1);
  float wisp = smoothstep(.62, .85, n2) * .4 * smoothstep(.35, .95, uv.y);
  float wipe = smoothstep(.08, .8, texture2D(uTrail, vec2(uv.x, 1. - uv.y)).r);
  float mist = clamp(bank + wisp, 0., 1.) * uCloud * (1. - wipe * .9);
  vec2 L = normalize(gp - p + vec2(1e-4));
  float n2b = fbm(q * 1.6 + fl + n1 * .5 + L * .07);
  float lit = clamp(.6 + (n2 - n2b) * 4., 0., 1.);
  col = mix(col, mix(uShade, uLit, lit), mist);
  float fn = fbm(q * 1.1 + vec2(t * .04, -t * .03));
  col = mix(col, mix(uLit, uShade, fn * .4), uFog * (.82 + .18 * fn) * (1. - wipe * .55));
  col += (hash(gl_FragCoord.xy + fract(t) * 100.) - .5) * (2. / 255.);
  gl_FragColor = vec4(col, 1.);
}`

const UNIFORMS = ['uRes', 'uFlow', 'uTime', 'uCloud', 'uFog', 'uDust', 'uTop', 'uHorizon', 'uLit', 'uShade', 'uGlowCol', 'uGlow', 'uTrail'] as const

export class Sky {
  private gl: WebGLRenderingContext
  private u: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>
  private texture: WebGLTexture | null

  private canvas: HTMLCanvasElement

  private constructor(canvas: HTMLCanvasElement, gl: WebGLRenderingContext, program: WebGLProgram) {
    this.canvas = canvas
    this.gl = gl
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const a = gl.getAttribLocation(program, 'a')
    gl.enableVertexAttribArray(a)
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
    this.u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) as Sky['u']
    this.texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.uniform1i(this.u.uTrail, 0)
  }

  static create(canvas: HTMLCanvasElement): Sky | null {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' })
    if (!gl) return null
    const program = compileProgram(gl, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }', SKY_FRAG)
    return program ? new Sky(canvas, gl, program) : null
  }

  resize(): void {
    const scale = innerWidth < 700 ? 0.45 : 0.55
    this.canvas.width = Math.max(2, Math.round(innerWidth * scale))
    this.canvas.height = Math.max(2, Math.round(innerHeight * scale))
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height)
  }

  uploadTrail(source: HTMLCanvasElement): void {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }

  draw(sc: Scene, time: number, flow: Float32Array): void {
    const { gl, u } = this
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height)
    gl.uniform2fv(u.uFlow, flow)
    gl.uniform1f(u.uTime, time)
    gl.uniform1f(u.uCloud, sc.cloud)
    gl.uniform1f(u.uFog, sc.fog)
    gl.uniform1f(u.uDust, sc.dust)
    gl.uniform3fv(u.uTop, sc.top)
    gl.uniform3fv(u.uHorizon, sc.horizon)
    gl.uniform3fv(u.uLit, sc.lit)
    gl.uniform3fv(u.uShade, sc.shade)
    gl.uniform3fv(u.uGlowCol, sc.glow)
    gl.uniform3fv(u.uGlow, sc.glowAt)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
