// The evening sky: deep blue overhead fading to gold on the horizon under the sun and a cooler lilac away from it, with
// the sun's disc and its glow; after sunset the Belt of Venus, then at night the stars and the moon. It's worked out
// from the direction each pixel looks in, so it stays right however the camera moves and tilts. One triangle that
// covers the screen, drawn before anything else.

import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, type PerspectiveCamera } from 'three'

import { BELT, BELT_PINK, EARTH_SHADOW, MOON_DIR, NIGHT, SKY_HORIZON_AWAY, SKY_HORIZON_SUN, SKY_ZENITH, SUN_COLOR, SUN_DIR } from './look'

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

  void main() {
    vec4 view = uInverseProjection * vec4(vNdc, 1.0, 1.0);
    vec3 dir = normalize((uCameraWorld * vec4(view.xyz / view.w, 0.0)).xyz);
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
    // the sun: a small bright disc (gone below the horizon once it sets), a tight glow and a wide warm haze around it
    float disc = pow(toSun, 2400.0) * 12.0 * smoothstep(-0.004, 0.002, dir.y);
    col += uSunColor * (disc + pow(toSun, 90.0) * 0.25 + pow(toSun, 5.0) * 0.22);
    // the night: stars, fading out low in the sky where the air is thick, and the moon with a soft halo
    if (uNight > 0.0) {
      float toMoon = max(dot(dir, uMoon), 0.0);
      col += vec3(0.85, 0.9, 1.0) * stars(dir) * uNight * smoothstep(0.005, 0.07, dir.y) * (1.0 - pow(toMoon, 40.0));
      col += vec3(0.55, 0.65, 0.9) * (pow(toMoon, 2500.0) * 0.3 + pow(toMoon, 120.0) * 0.06) * uNight;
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
        col = mix(col, moon, smoothstep(1.0, 0.93, edge) * uNight);
      }
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

export interface Sky {
  readonly mesh: Mesh
  // before each frame: where the camera looks from
  follow(camera: PerspectiveCamera): void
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
    },
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return {
    mesh,
    follow(camera) {
      material.uniforms.uInverseProjection.value = camera.projectionMatrixInverse
      material.uniforms.uCameraWorld.value = camera.matrixWorld
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
