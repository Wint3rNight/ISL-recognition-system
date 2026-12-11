// The evening sky: deep blue overhead fading to gold on the horizon under the sun and a cooler lilac away from it, with
// the sun's disc and its glow; after sunset the Belt of Venus, then at night the stars, the moon and now and then a
// shooting star. It's worked out
// from the direction each pixel looks in, so it stays right however the camera moves and tilts. One triangle that
// covers the screen, drawn before anything else.

import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from 'three'

import { BELT, BELT_PINK, EARTH_SHADOW, ECLIPSE, MOON_DIR, NIGHT, SKY_HORIZON_AWAY, SKY_HORIZON_SUN, SKY_ZENITH, SPACE, SUN_COLOR, SUN_DIR } from './look'

const METEORS = 3 // shooting stars that can be in the sky at once
const METEOR_LIFE = 0.85 // s, for the head to cross its path
const METEOR_TAIL = 0.4 // how much of its path the tail covers

const vertexShader = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform mat4 uInverseProjection;
  uniform mat4 uCameraWorld;
  uniform vec3 uSun;
  uniform vec3 uSunColor;
  uniform vec3 uZenith;
  uniform vec3 uHorizonSun;
  uniform vec3 uHorizonAway;
  uniform vec3 uBelt;
  uniform vec3 uShadow;
  uniform float uBeltStrength;
  uniform vec3 uMoon;
  uniform float uNight;
  uniform float uSpace;
  uniform float uEclipse;
  // shooting stars: where each one's path starts and ends, how far along it the head is (x, 0 to 1) and how bright it
  // is (y, 0 when there's none)
  #define METEORS ${METEORS}
  uniform vec3 uMeteorFrom[METEORS];
  uniform vec3 uMeteorTo[METEORS];
  uniform vec2 uMeteor[METEORS];
  varying vec2 vNdc;

  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  // Stars: the sky is cut into small cells and a few cells hold one, at a random spot. Each is drawn at least about a
  // pixel wide (fwidth: how many cells one pixel covers), dimmer when it's widened, so it doesn't flicker as the camera
  // moves.
  float stars(vec3 dir) {
    vec3 p = dir * 240.0;
    vec3 cell = floor(p);
    float pick = hash(cell);
    if (pick < 0.86) return 0.0;
    vec3 spot = cell + 0.2 + 0.6 * vec3(hash(cell + 17.1), hash(cell + 31.7), hash(cell + 5.3));
    float pixel = length(fwidth(p));
    float radius = max(0.09, pixel * 0.9);
    float brightness = (pick - 0.86) / 0.14;
    brightness *= brightness;
    return smoothstep(radius, 0.0, length(p - spot)) * brightness * (0.09 / radius) * 5.0;
  }

  // Shooting stars: a bright head with a tail behind it that thins out toward its far end. The streak is about a pixel
  // wide whatever the screen (pixel: how much of the sky one pixel covers), and dimmer when it's widened, like the stars.
  vec3 meteors(vec3 dir, float pixel) {
    vec3 light = vec3(0.0);
    float width = max(pixel, 0.0003);
    float thin = min(1.5, 0.0009 / width);
    for (int i = 0; i < METEORS; i++) {
      vec2 m = uMeteor[i];
      if (m.y <= 0.0) continue;
      vec3 head = normalize(mix(uMeteorFrom[i], uMeteorTo[i], m.x));
      vec3 tail = normalize(mix(uMeteorFrom[i], uMeteorTo[i], max(0.0, m.x - ${METEOR_TAIL.toFixed(2)})));
      vec3 along = head - tail;
      // the nearest point on the streak, 0 at the tail's end to 1 at the head
      float h = clamp(dot(dir - tail, along) / max(dot(along, along), 1e-10), 0.0, 1.0);
      float streak = smoothstep(width * 1.3, 0.0, length(dir - tail - along * h)) * h * h;
      float spark = smoothstep(width * 2.2, 0.0, length(dir - head));
      light += (vec3(0.8, 0.87, 1.0) * streak + vec3(0.92, 1.0, 0.94) * spark * 1.6) * m.y * thin;
    }
    return light;
  }

  void main() {
    vec4 view = uInverseProjection * vec4(vNdc, 1.0, 1.0);
    vec3 dir = normalize((uCameraWorld * vec4(view.xyz / view.w, 0.0)).xyz);
    float pixel = length(fwidth(dir));
    float toSun = max(dot(dir, uSun), 0.0);
    // how close to the sun's side of the sky this direction is, looking around the horizon
    float sunSide = max(dot(normalize(dir.xz + 1e-5), normalize(uSun.xz)), 0.0);
    vec3 horizon = mix(uHorizonAway, uHorizonSun, sunSide * sunSide);
    vec3 col = mix(horizon, uZenith, pow(smoothstep(-0.02, 0.65, dir.y), 0.55));
    col = mix(col, horizon * 0.85, smoothstep(0.0, -0.2, dir.y));
    // away from the sun: the pink Belt of Venus low in the sky, over the blue-grey shadow of the Earth on the horizon
    float away = max(dot(normalize(dir.xz + 1e-5), -normalize(uSun.xz)), 0.0);
    away *= away;
    col = mix(col, uBelt, away * smoothstep(0.02, 0.1, dir.y) * smoothstep(0.32, 0.12, dir.y) * 0.55 * uBeltStrength);
    col = mix(col, uShadow * (1.0 - 0.6 * uNight), away * smoothstep(0.13, -0.05, dir.y) * 0.45 * uBeltStrength);
    // climbing out into space in the finale: the sky goes black (the stars stay, and no air dims them low down)
    col *= 1.0 - uSpace;
    // the sun: a small bright disc (gone below the horizon once it sets), a tight glow and a wide warm haze around it
    float disc = pow(toSun, 2400.0) * 12.0 * smoothstep(-0.004, 0.002, dir.y);
    col += uSunColor * (disc + pow(toSun, 90.0) * 0.25 + pow(toSun, 5.0) * 0.22);
    // the night: stars, fading out low in the sky where the air is thick, and the moon with a soft halo
    if (uNight > 0.0) {
      float toMoon = max(dot(dir, uMoon), 0.0);
      // in an eclipse (uEclipse, 0 to 1) the Earth's shadow slides over the moon: eased is how far it has come, cover
      // how much of the moon it hides (look.ts works out the same). The moon's glow goes, and the stars around it come out.
      float eased = smoothstep(0.0, 1.0, uEclipse);
      float cover = smoothstep(0.3, 0.95, eased);
      col += vec3(0.85, 0.9, 1.0) * stars(dir) * uNight * mix(smoothstep(0.005, 0.07, dir.y), 1.3, uSpace) * (1.0 - pow(toMoon, 40.0) * (1.0 - cover));
      vec3 glow = mix(vec3(0.55, 0.65, 0.9), vec3(0.5, 0.24, 0.16), cover) * (1.0 - 0.8 * cover);
      col += glow * (pow(toMoon, 2500.0) * 0.3 + pow(toMoon, 120.0) * 0.06) * uNight;
      // the disc (bigger than the real moon, so it reads) with a few darker seas, on axes across it
      vec3 right = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
      vec3 up = cross(right, uMoon);
      vec2 m = vec2(dot(dir, right), dot(dir, up)) / 0.0145;
      float edge = length(m);
      if (edge < 1.1 && dot(dir, uMoon) > 0.0) {
        float seas = smoothstep(0.55, 0.15, length(m - vec2(-0.28, 0.22))) * 0.3
          + smoothstep(0.4, 0.1, length(m - vec2(0.3, -0.05))) * 0.22
          + smoothstep(0.32, 0.05, length(m - vec2(0.02, -0.5))) * 0.18;
        vec3 moon = vec3(1.0, 0.97, 0.92) * 1.15 * (1.0 - seas) * (1.0 - 0.2 * edge * edge);
        // the Earth's shadow: a disc almost three moons wide, coming in from the lower left. Inside it the moon is lit
        // only by sunlight bent through the Earth's air, so it's a dim copper red, darkest toward the shadow's middle.
        // While part of the moon is still in sunlight the shadowed part looks almost black next to it.
        if (eased > 0.0) {
          vec2 centre = mix(vec2(-4.2, -1.2), vec2(-0.35, -0.1), eased);
          float d = length(m - centre);
          float shadow = smoothstep(2.7 + 0.3, 2.7 - 0.3, d);
          vec3 copper = mix(vec3(0.24, 0.05, 0.025), vec3(0.62, 0.25, 0.11), smoothstep(0.9, 2.7, d));
          copper *= (1.0 - seas * 0.7) * mix(0.3, 1.0, smoothstep(0.8, 1.0, eased));
          moon = mix(moon, copper, shadow);
        }
        col = mix(col, moon, smoothstep(1.0, 0.93, edge) * uNight);
      }
      // shooting stars burn up in the air, in front of the moon; low down they fade out like the stars
      col += meteors(dir, pixel) * uNight * smoothstep(0.0, 0.06, dir.y);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

export interface Sky {
  readonly mesh: Mesh
  // before each frame: where the camera looks from
  follow(camera: PerspectiveCamera): void
  // a shooting star whose head goes from one direction in the sky to another, starting now (time in seconds);
  // strength 1 is a bright one. With all of them in use, the oldest one gives way.
  meteor(from: Vector3, to: Vector3, time: number, strength: number): void
  // before each frame: moves the shooting stars on
  update(time: number): void
  dispose(): void
}

export function createSky(): Sky {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uInverseProjection: { value: null },
      uCameraWorld: { value: null },
      uSun: { value: SUN_DIR },
      uSunColor: { value: SUN_COLOR },
      uZenith: { value: SKY_ZENITH },
      uHorizonSun: { value: SKY_HORIZON_SUN },
      uHorizonAway: { value: SKY_HORIZON_AWAY },
      uBelt: { value: BELT_PINK },
      uShadow: { value: EARTH_SHADOW },
      uBeltStrength: BELT,
      uMoon: { value: MOON_DIR },
      uNight: NIGHT,
      uSpace: SPACE,
      uEclipse: ECLIPSE,
      uMeteorFrom: { value: Array.from({ length: METEORS }, () => new Vector3(0, 1, 0)) },
      uMeteorTo: { value: Array.from({ length: METEORS }, () => new Vector3(0, 1, 0)) },
      uMeteor: { value: Array.from({ length: METEORS }, () => new Vector2()) },
    },
  })
  const meteorFrom = material.uniforms.uMeteorFrom.value as Vector3[]
  const meteorTo = material.uniforms.uMeteorTo.value as Vector3[]
  const meteorNow = material.uniforms.uMeteor.value as Vector2[]
  const started = Array.from({ length: METEORS }, () => ({ at: -1e9, strength: 0 }))
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return {
    mesh,
    follow(camera) {
      material.uniforms.uInverseProjection.value = camera.projectionMatrixInverse
      material.uniforms.uCameraWorld.value = camera.matrixWorld
    },
    meteor(from, to, time, strength) {
      let slot = 0
      for (let i = 1; i < METEORS; i++) if (started[i].at < started[slot].at) slot = i
      meteorFrom[slot].copy(from)
      meteorTo[slot].copy(to)
      started[slot].at = time
      started[slot].strength = strength
    },
    update(time) {
      for (let i = 0; i < METEORS; i++) {
        const t = (time - started[i].at) / METEOR_LIFE
        if (t < 0 || t > 1) {
          meteorNow[i].set(0, 0)
          continue
        }
        // it flares up fast, burns brightest a little before halfway, and is gone by the end of its path
        const brightness = Math.min(1, t / 0.1) * (1 - Math.max(0, (t - 0.4) / 0.6)) ** 1.5
        meteorNow[i].set(t, brightness * started[i].strength)
      }
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
