// The Earth at night, for the finale: NASA's "Earth at Night" map (city lights seen by the Suomi NPP satellite, a
// public-domain image) on a globe of the real size, placed so it lines up with the mountains (geo.ts). A thin edge of
// daylight shows on its western side, where the sun has just set, and a ring of air round it. The light that lifted
// off Everest's summit is one point on the Himalaya by the end; then points of light come up across India, outward
// from it, each staying in its own place and breathing softly, now and then brightening: people talking face to face,
// everywhere. An illustration, not data: no numbers, nothing "live", and no lines between places (the site is for
// talking in person, not calls).
//
// It has its own scene and camera (the camera copies the world's, but sees out to 200,000 km instead of 140), drawn
// after the clouds (post.ts). The map is fetched only when it's about to be needed (load()), and decoded off the page's
// main thread, so fetching it doesn't make the scroll stutter.

import {
  AdditiveBlending,
  BackSide,
  Color,
  ImageBitmapLoader,
  type IUniform,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
} from 'three'

import nightLarge from './assets/earth-night-4096.jpg?url'
import nightSmall from './assets/earth-night-2048.jpg?url'
import { direction, EARTH_AXES, EARTH_CENTRE, EARTH_RADIUS, place } from './geo'
import { INDIA, INDIA_WEST, LAND, SUMMIT } from './finale'

// where the points come up (latitude, longitude)
const CITIES = {
  delhi: [28.61, 77.21],
  mumbai: [19.08, 72.88],
  kolkata: [22.57, 88.36],
  chennai: [13.08, 80.27],
  bengaluru: [12.97, 77.59],
  hyderabad: [17.39, 78.49],
  ahmedabad: [23.02, 72.57],
  pune: [18.52, 73.86],
  jaipur: [26.91, 75.79],
  lucknow: [26.85, 80.95],
  guwahati: [26.14, 91.74],
  kochi: [9.93, 76.27],
  bhopal: [23.26, 77.41],
  patna: [25.59, 85.14],
  bhubaneswar: [20.3, 85.82],
  chandigarh: [30.73, 76.78],
  srinagar: [34.08, 74.8],
  nagpur: [21.15, 79.09],
  indore: [22.72, 75.86],
  surat: [21.17, 72.83],
  visakhapatnam: [17.69, 83.22],
  coimbatore: [11.02, 76.96],
  varanasi: [25.32, 82.97],
  ranchi: [23.34, 85.31],
  raipur: [21.25, 81.63],
  dehradun: [30.32, 78.03],
  shillong: [25.58, 91.89],
  thiruvananthapuram: [8.52, 76.94],
  panaji: [15.49, 73.83],
  imphal: [24.82, 93.94],
  amritsar: [31.63, 74.87],
  jodhpur: [26.24, 73.02],
  madurai: [9.93, 78.12],
  vijayawada: [16.51, 80.65],
} as const
const GOLD = new Color(1, 0.78, 0.46) // like the city lights
const LIFT = 2.5 // km the light rises off the summit
const RIPPLE = 1100 // km a second: how fast the points come up outward from the summit

const globeVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

// The ground: each point's latitude and longitude, worked out from its direction from the Earth's centre, says
// where on the map it is. On the night side, the map (its cities and the land faintly lit); toward the sun, the lights
// fade and a hazy blue edge of daylight shows; and near the edge of the disc, the air thickens over it.
const globeFragment = /* glsl */ `
  uniform sampler2D tNight;
  uniform float uMap; // 1 once the map has loaded
  uniform float uTexel; // how wide one of the map's pixels is on the ground (km)
  uniform float uOpacity;
  uniform vec3 uSun;
  uniform vec3 uCentre;
  uniform vec3 uEast;
  uniform vec3 uUp;
  uniform vec3 uNorth;
  varying vec3 vWorld;
  void main() {
    vec3 n = normalize(vWorld - uCentre);
    vec3 e = uEast * n.x + uUp * n.y - uNorth * n.z; // back to the Earth's own axes
    float lat = asin(clamp(e.z, -1.0, 1.0));
    float lon = atan(e.y, e.x);
    vec3 night = texture2D(tNight, vec2(lon / 6.2831853 + 0.5, lat / 3.1415927 + 0.5)).rgb;
    // up close the map is magnified, each of its pixels many screen pixels wide, and its lights blur into soft blobs:
    // there, each light is squeezed toward its bright middle, so it reads as a smaller, sharper point
    float magnified = smoothstep(1.5, 12.0, uTexel / max(length(fwidth(vWorld)), 1e-4));
    night = mix(night, pow(night, vec3(2.2)) * 2.2, magnified);
    float day = smoothstep(-0.06, 0.3, dot(n, uSun));
    float rim = pow(1.0 - max(dot(n, normalize(cameraPosition - vWorld)), 0.0), 3.0);
    vec3 col = mix(vec3(0.01, 0.014, 0.03), night * 1.2, uMap) * (1.0 - 0.95 * day);
    col += vec3(0.26, 0.4, 0.68) * day * 0.55;
    col += mix(vec3(0.02, 0.035, 0.09), vec3(0.32, 0.52, 0.95), day) * rim * 0.9;
    gl_FragColor = vec4(col, uOpacity);
    #include <colorspace_fragment>
  }
`

// The air round the Earth: a ring just outside its edge, brightest right at the edge (where a line of sight passes
// through the most air) and fading out; dim blue on the night side, bright where the sun is, warm where it has just
// set. Worked out from how close each line of sight passes to the Earth's centre.
const airFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uCentre;
  uniform float uRadius;
  uniform float uOuter;
  uniform float uOpacity;
  varying vec3 vWorld;
  void main() {
    vec3 dir = normalize(vWorld - cameraPosition);
    vec3 toCentre = uCentre - cameraPosition;
    vec3 closest = cameraPosition + dir * dot(toCentre, dir);
    float pass_ = length(closest - uCentre);
    float k = clamp(1.0 - (pass_ - uRadius) / (uOuter - uRadius), 0.0, 1.0);
    float sun = dot(normalize(closest - uCentre), uSun);
    vec3 col = mix(vec3(0.05, 0.09, 0.22) * 0.6, vec3(0.42, 0.62, 1.0) * 1.7, smoothstep(-0.25, 0.35, sun));
    col = mix(col, vec3(1.0, 0.55, 0.25) * 1.2, exp(-sun * sun * 60.0) * 0.6);
    gl_FragColor = vec4(col * k * k * uOpacity, 1.0);
  }
`

// A soft round glow that always faces the camera: the light over the summit, and the points across India.
const glowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv - 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const glowFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    float r = length(vUv) * 2.0;
    float glow = exp(-r * r * 30.0) * 2.5 + exp(-r * r * 5.0) * 0.45;
    gl_FragColor = vec4(uColor, glow * uAlpha * smoothstep(1.0, 0.7, r));
  }
`

interface Point {
  mesh: Mesh
  alpha: IUniform<number>
  delay: number // s after the camera arrives
  period: number // s, of its breathing
  phase: number
  flareEvery: number // s between its brightenings
}

export interface Globe {
  readonly scene: Scene
  readonly camera: PerspectiveCamera
  // fetches the map (the smaller one for small screens); safe to call more than once. onLoad gets the texture, to be
  // sent to the graphics card at a quiet moment
  load(small: boolean, onLoad: (texture: Texture) => void): void
  // before each frame: f is the finale (0 to 1), `time` the world's clock (s), `view` the world's camera, `height`
  // its height (km), `still` true with reduced motion (the points are simply there, nothing moves)
  update(f: number, time: number, view: PerspectiveCamera, height: number, still: boolean): void
  dispose(): void
}

export function createGlobe(): Globe {
  const scene = new Scene()
  const camera = new PerspectiveCamera(34, 1, 0.5, 200000)
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(thing: T) => (disposables.push(thing), thing)

  // the sun, behind the Earth and a little to the west of India, so a thin edge of daylight shows on that side
  const sun = INDIA.clone().negate().addScaledVector(INDIA_WEST, 0.6).normalize()

  const globeUniforms = {
    tNight: { value: null as Texture | null },
    uMap: { value: 0 },
    uTexel: { value: 1 },
    uOpacity: { value: 0 },
    uSun: { value: sun },
    uCentre: { value: EARTH_CENTRE },
    uEast: { value: EARTH_AXES.east },
    uUp: { value: EARTH_AXES.up },
    uNorth: { value: EARTH_AXES.north },
  }
  const globe = new Mesh(
    keep(new SphereGeometry(EARTH_RADIUS, 192, 96)),
    keep(new ShaderMaterial({ vertexShader: globeVertex, fragmentShader: globeFragment, uniforms: globeUniforms, transparent: true })),
  )
  globe.position.copy(EARTH_CENTRE)
  scene.add(globe)

  const OUTER = EARTH_RADIUS * 1.025
  const airUniforms = { uSun: { value: sun }, uCentre: { value: EARTH_CENTRE }, uRadius: { value: EARTH_RADIUS }, uOuter: { value: OUTER }, uOpacity: { value: 0 } }
  const air = new Mesh(
    keep(new SphereGeometry(OUTER, 128, 64)),
    keep(
      new ShaderMaterial({
        vertexShader: globeVertex,
        fragmentShader: airFragment,
        uniforms: airUniforms,
        side: BackSide,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    ),
  )
  air.position.copy(EARTH_CENTRE)
  scene.add(air)

  const glowGeometry = keep(new PlaneGeometry(1, 1))
  const makeGlow = (alpha: IUniform<number>) => {
    const mesh = new Mesh(
      glowGeometry,
      keep(
        new ShaderMaterial({
          vertexShader: glowVertex,
          fragmentShader: glowFragment,
          uniforms: { uColor: { value: GOLD }, uAlpha: alpha },
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          depthTest: false, // all are on the side facing the camera; depth tested, one near the edge would dip into the Earth
        }),
      ),
    )
    mesh.renderOrder = 1
    scene.add(mesh)
    return mesh
  }

  // the light over the summit
  const lightAlpha = { value: 0 }
  const light = makeGlow(lightAlpha)
  const lightAt = new Vector3()

  // the points across India, coming up outward from the summit, each with its own rhythm
  const summitDirection = SUMMIT.clone().sub(EARTH_CENTRE).normalize()
  const points: Point[] = Object.values(CITIES).map(([lat, lon], i) => {
    const alpha = { value: 0 }
    const mesh = makeGlow(alpha)
    place(lat, lon, 5, mesh.position)
    const distance = direction(lat, lon).angleTo(summitDirection) * EARTH_RADIUS
    return { mesh, alpha, delay: 0.3 + distance / RIPPLE + (i % 3) * 0.12, period: 3.2 + (i % 5) * 0.55, phase: i * 2.1, flareEvery: 7 + (i % 7) * 1.4 }
  })

  let landedAt = -1 // when the camera arrived (s), or -1
  let small = false
  let loading = false

  // how big a glow should be (world units) to look `pixels` across at `at`
  const sized = (mesh: Mesh, at: Vector3, pixels: number) => {
    const distance = at.distanceTo(camera.position)
    const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, innerHeight)
    mesh.position.copy(at)
    mesh.scale.setScalar(distance * perPixel * pixels)
    mesh.quaternion.copy(camera.quaternion)
  }
  return {
    scene,
    camera,
    load(wantSmall, onLoad) {
      if (loading) return
      loading = true
      small = wantSmall
      const loader = new ImageBitmapLoader()
      loader.setOptions({ imageOrientation: 'flipY' }) // what flipY does for an ordinary image, done while decoding
      loader.load(small ? nightSmall : nightLarge, (bitmap) => {
        const texture = new Texture(bitmap)
        texture.flipY = false
        texture.colorSpace = SRGBColorSpace
        texture.anisotropy = 4
        texture.needsUpdate = true
        globeUniforms.tNight.value = keep(texture)
        globeUniforms.uMap.value = 1
        globeUniforms.uTexel.value = (2 * Math.PI * EARTH_RADIUS) / bitmap.width
        disposables.push({ dispose: () => bitmap.close() })
        onLoad(texture)
      })
    },
    update(f, time, view, height, still) {
      camera.position.copy(view.position)
      camera.quaternion.copy(view.quaternion)
      if (camera.fov !== view.fov || camera.aspect !== view.aspect) {
        camera.fov = view.fov
        camera.aspect = view.aspect
        camera.updateProjectionMatrix()
      }
      camera.updateMatrixWorld()

      // the Earth fades in as the camera climbs past the cloud sea's world (the mountains fade out over the same
      // heights, in the world's other parts)
      const shown = smooth(15, 50, height)
      globeUniforms.uOpacity.value = shown
      // the ring of air only from outside it (it's 160 km deep): from inside, it isn't a ring
      airUniforms.uOpacity.value = shown * smooth(170, 450, height)
      globe.visible = air.visible = shown > 0

      // the light: it lifts a little off the summit and stays, breathing softly; from close up a bright point, from
      // space a smaller one, a little bigger than the points that come up round it
      lightAlpha.value = f > 0 ? Math.min(1, f / 0.03) * (still ? 1 : 0.88 + 0.12 * Math.sin(time * 1.9)) : 0
      lightAt.copy(SUMMIT)
      lightAt.y += LIFT * smooth(0, 0.08, f)
      sized(light, lightAt, 40 - 24 * smooth(20, 1500, height))
      light.visible = lightAlpha.value > 0

      // once the camera has arrived, the points: each fades in (the near ones first), then breathes, and now and then
      // brightens for a moment; scrolling back up, they fade out
      if (f >= LAND && landedAt < 0) landedAt = time
      if (f < LAND - 0.05) landedAt = -1
      const arrived = smooth(LAND - 0.05, LAND, f)
      for (const point of points) {
        let alpha = 0
        let flare = 0
        if (still) alpha = f >= LAND ? 0.65 : 0
        else if (landedAt >= 0) {
          const t = time - landedAt - point.delay
          if (t > 0) {
            const k = (t + point.phase) % point.flareEvery
            flare = Math.exp(-(((k - 0.8) / 0.45) ** 2))
            alpha = smooth(0, 1.2, t) * (0.42 + 0.16 * Math.sin((time / point.period) * Math.PI * 2 + point.phase) + 0.55 * flare)
          }
        }
        point.alpha.value = alpha * arrived
        point.mesh.visible = point.alpha.value > 0.005
        if (point.mesh.visible) sized(point.mesh, point.mesh.position, 11 + 7 * flare)
      }
    },
    dispose() {
      for (const thing of disposables) thing.dispose()
    },
  }
}

function smooth(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}
