// The mountains: real heights around Everest (assets/himalaya.bin) as a terrain mesh. Rock is warm grey, darker in the
// valleys; snow lies where it's high and not too steep, its edge broken up by noise; fine detail too small for the
// mesh is added to the lighting; the low evening sun lights the ridges from the side while the sky lights the shadows;
// and distance adds haze in the sky's own colours, thicker low down, so the far peaks fade into the air.

import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector4 } from 'three'

import heightsUrl from './assets/himalaya.bin?url'
import { CLIMB, LIGHT_COLOR, LIGHT_DIR, LIT_ABOVE, SKY_HORIZON_AWAY, SKY_HORIZON_SUN, SKY_ZENITH, SPACE, SUN_DIR } from './look'

const WIDTH_KM = 103 // east to west
const DEPTH_KM = 69 // north to south
const COLUMNS = 384
const ROWS = 256
const LIFT = 1.0 // how much the heights are raised (1: as measured)
const EDGE_KM = 1.4 // the ground the edges sink to, so the mesh never ends in a cliff
const SNOW_LINE_KM = 5.3

const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uLight;
  uniform vec3 uLightColor;
  uniform float uLitAbove;
  uniform float uSpace; // the finale's climb into space: the mountains fade out
  uniform float uClimb; // the finale's climb away from the mountains: they melt into the haze, edges first
  uniform vec2 uHalf; // half the ground's width and depth (km)
  uniform vec3 uZenith;
  uniform vec3 uHorizonSun;
  uniform vec3 uHorizonAway;
  uniform float uSnowLine;
  uniform vec4 uFlash; // a clicked summit's flash: where (x, z), how wide (km), how bright now
  varying vec3 vWorld;
  varying vec3 vNormal;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      sum += amp * noise(p);
      p = p * 2.07 + 13.1;
      amp *= 0.5;
    }
    return sum;
  }

  void main() {
    vec3 n = normalize(vNormal);
    // fine relief the mesh is too coarse for: the slope of a noise field, pressed into the normal
    vec2 q = vWorld.xz * 2.4;
    float h0 = fbm(q);
    vec3 bump = vec3(fbm(q + vec2(0.04, 0.0)) - h0, 0.0, fbm(q + vec2(0.0, 0.04)) - h0) / 0.04;
    n = normalize(n - bump * 0.16);
    float wobble = noise(vWorld.xz * 1.7) * 0.6 + noise(vWorld.xz * 6.0) * 0.4;
    float snow = smoothstep(uSnowLine - 0.4, uSnowLine + 0.2, vWorld.y + (wobble - 0.5) * 0.8) * smoothstep(0.5, 0.78, n.y + (wobble - 0.5) * 0.3);
    vec3 rock = mix(vec3(0.16, 0.14, 0.13), vec3(0.34, 0.31, 0.29), smoothstep(3.0, 7.0, vWorld.y)) * (0.75 + 0.5 * h0);
    vec3 albedo = mix(rock, vec3(0.93, 0.94, 0.98), snow);
    vec3 view = normalize(vWorld - cameraPosition);
    float sunSide = max(dot(normalize(view.xz + 1e-5), normalize(uSun.xz)), 0.0);
    vec3 horizon = mix(uHorizonAway, uHorizonSun, sunSide * sunSide);
    // the main light (the sun, then the moon), only above the earth's shadow once the sun has set
    float lit = max(dot(n, uLight) * 0.85 + 0.15, 0.0) * smoothstep(uLitAbove - 0.35, uLitAbove + 0.35, vWorld.y);
    vec3 skyLight = mix(horizon * 0.5, uZenith * 1.6, n.y * 0.5 + 0.5);
    vec3 col = albedo * (uLightColor * lit * 2.6 + skyLight * 0.9);
    col += albedo * vec3(1.0, 0.9, 0.8) * uFlash.w * smoothstep(uFlash.z, 0.0, length(vWorld.xz - uFlash.xy));
    float dist = length(vWorld - cameraPosition);
    float thickness = 0.03 * exp(-(vWorld.y - 4.0) * 0.4);
    col = mix(col, horizon * 0.95, 1.0 - exp(-dist * thickness));
    // Climbing away in the finale, the ground would show as a patch of land with an edge (it's only so big): its
    // outer parts melt into the haze first, then the whole of it.
    vec2 inside = uHalf - abs(vWorld.xz); // km in from the nearest edge
    float edge = 1.0 - smoothstep(0.0, 20.0, min(inside.x, inside.y));
    col = mix(col, horizon * 0.85, max(edge * smoothstep(0.0, 0.25, uClimb), smoothstep(0.2, 1.0, uClimb)));
    gl_FragColor = vec4(col * (1.0 - uSpace), 1.0);
    #include <colorspace_fragment>
  }
`

export interface Terrain {
  readonly mesh: Mesh
  // the ground's height (km) at (x, z), as the mesh has it; the sunk edge height outside it
  heightAt(x: number, z: number): number
  // lights up the ground within `radius` km of (x, z), by `strength` (0 for none)
  flash(x: number, z: number, radius: number, strength: number): void
  dispose(): void
}

export async function loadTerrain(): Promise<Terrain> {
  const metres = new Uint16Array(await (await fetch(heightsUrl)).arrayBuffer())
  if (metres.length !== COLUMNS * ROWS) throw new Error('the height map is the wrong size')
  const geometry = new PlaneGeometry(WIDTH_KM, DEPTH_KM, COLUMNS - 1, ROWS - 1)
  geometry.rotateX(-Math.PI / 2) // lie flat; the first row is the north edge
  const position = geometry.attributes.position
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const i = row * COLUMNS + column
      const u = column / (COLUMNS - 1)
      const v = row / (ROWS - 1)
      const edge = Math.min(u, 1 - u, v, 1 - v)
      const keep = edge >= 0.12 ? 1 : (edge / 0.12) ** 2 * (3 - 2 * (edge / 0.12))
      const height = (metres[i] / 1000) * LIFT
      position.setY(i, EDGE_KM + (height - EDGE_KM) * keep)
    }
  }
  geometry.computeVertexNormals()
  // the heights the mesh ended up with, row by row from the north edge, for heightAt()
  const heights = new Float32Array(COLUMNS * ROWS)
  for (let i = 0; i < heights.length; i++) heights[i] = position.getY(i)
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    toneMapped: false,
    uniforms: {
      uSun: { value: SUN_DIR },
      uLight: { value: LIGHT_DIR },
      uLightColor: { value: LIGHT_COLOR },
      uLitAbove: LIT_ABOVE,
      uSpace: SPACE,
      uClimb: CLIMB,
      uHalf: { value: new Vector2(WIDTH_KM / 2, DEPTH_KM / 2) },
      uZenith: { value: SKY_ZENITH },
      uHorizonSun: { value: SKY_HORIZON_SUN },
      uHorizonAway: { value: SKY_HORIZON_AWAY },
      uSnowLine: { value: SNOW_LINE_KM },
      uFlash: { value: new Vector4() },
    },
  })
  const mesh = new Mesh(geometry, material)
  return {
    mesh,
    heightAt(x, z) {
      const u = ((x + WIDTH_KM / 2) / WIDTH_KM) * (COLUMNS - 1)
      const v = ((z + DEPTH_KM / 2) / DEPTH_KM) * (ROWS - 1)
      if (u < 0 || v < 0 || u >= COLUMNS - 1 || v >= ROWS - 1) return EDGE_KM
      const c = Math.floor(u)
      const r = Math.floor(v)
      const fu = u - c
      const fv = v - r
      const at = (row: number, column: number) => heights[row * COLUMNS + column]
      const top = at(r, c) + (at(r, c + 1) - at(r, c)) * fu
      const bottom = at(r + 1, c) + (at(r + 1, c + 1) - at(r + 1, c)) * fu
      return top + (bottom - top) * fv
    },
    flash(x, z, radius, strength) {
      material.uniforms.uFlash.value.set(x, z, radius, strength)
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
