// The clouds: a layer between CLOUD_BASE and CLOUD_TOP, ray marched every frame at half resolution and laid over the
// scene. For each pixel a ray steps through the layer (stopping at the mountains, read from the scene's depth, so the
// peaks stand out of it); at each step the noise texture says how dense the cloud is, a few steps toward the sun say
// how much sunlight reaches that point, and the light scattered toward the camera adds up while the cloud in front
// hides what's behind. Silver edges come from forward scattering, soft bright rims from the "powder" term.
//
// Keeping them smooth, still or moving: each pixel's steps start at an offset from a blue noise texture (a fine, even
// grain with no pattern), each frame is smoothed over its neighbours (leaving out ones at another depth, so nothing
// smears over a mountain's edge), then blended into the last few frames, and stretched back to full size by depth
// too. When frames run long, the world draws them at a lower resolution (setResolution): with each frame clean on its own, that
// change doesn't show as a burst of grain.
//
// The pointer plays with them two ways. Inside the clouds (the first screen) it parts the wisps around the camera,
// through a small picture of where it has been. Above them it pushes the sea of clouds aside: its line of sight each
// move sweeps a narrow beam from the camera across where the pointer went, and the cloud inside the beam thins away
// over a moment, so you see into the sea and through it to the valleys below; the sweeps drift with the clouds, and
// once the pointer rests they fade and the cloud fills back in. Along the line of sight, not straight down: the camera
// looks across the sea at a low angle, and a hole cut straight down would only show its far wall. A click on a summit sends an
// echo: three rings of light that spread out over the cloud tops from the peak, each wider and fainter. At night a
// click on a cloud lights it from inside, like lightning deep in it: a soft flash and a weaker second flicker, with a
// faint one far off now and then on its own.

import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, Matrix4, NearestFilter, RedFormat, RepeatWrapping, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type DepthTexture, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three'
import { Pass } from 'postprocessing'

import { BLUE_NOISE, BLUE_NOISE_SIZE } from './blueNoise'
import { CLOUD_BASE, CLOUD_TOP, LIGHT_COLOR, LIGHT_DIR, LIT_ABOVE, NIGHT, SKY_HORIZON_AWAY, SKY_HORIZON_SUN, SKY_ZENITH, SPACE, SUN_DIR } from './look'

const SCALE = 0.5 // of the screen's resolution, at full quality
const TRAIL_W = 64 // the pointer's trail, as a small picture of the screen
const TRAIL_H = 36
const TRAIL_RADIUS = 0.07 // of the screen's width
const TRAIL_FADE = 0.95 // kept each frame, so the parted wisps drift closed again
const WAKE = 24 // sweeps in the wake (the pointer's path through the clouds)
const WAKE_HEIGHT = CLOUD_TOP - 0.35 // about where the beam meets the cloud tops, km
const WAKE_WIDTH = 0.038 // the beam's radius, per kilometre along it (so radians, seen from the camera)
const WAKE_STEP = 0.03 // radians the pointer turns the beam before a new sweep starts
const WAKE_JUMP = 0.35 // radians: a jump bigger than this starts the trail afresh instead of sweeping across
const WAKE_IN = 0.35 // seconds for the cloud in a new sweep to thin away
const WAKE_LIFE = 4.5 // seconds until it has filled back in
const ECHOES = 3 // echoes that can spread at once
const ECHO_SPEED = 2.3 // how fast a ring spreads, km per second
const ECHO_LIFE = 7.5 // seconds until an echo has faded out
const BOLT_GAP = 1 // seconds a clicked flash must wait after the last one
const WIND = new Vector3(0.06, 0, 0.015) // how the cloud shapes drift, km per second (see density() below)
const GLOW_DAY = new Color('#ffd4ac').multiplyScalar(0.8) // an echo's light on the clouds by day, and at night
const GLOW_NIGHT = new Color('#b4c8ff').multiplyScalar(1.0)

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`

const marchShader = /* glsl */ `
  precision highp sampler3D;
  #include <packing>
  uniform sampler3D tNoise;
  uniform sampler2D tDepth;
  uniform sampler2D tTrail;
  uniform sampler2D tBlue; // blue noise, for the step offsets
  uniform float uJitterShift; // added to it, a little more each frame (0 to 1)
  uniform mat4 uInverseProjection;
  uniform mat4 uCameraWorld;
  uniform vec3 uCamera;
  uniform float uNear;
  uniform float uFar;
  uniform float uTime;
  uniform float uFrame;
  uniform vec3 uSun;
  uniform vec3 uLight;
  uniform vec3 uLightColor;
  uniform float uLitAbove;
  uniform vec3 uZenith;
  uniform vec3 uHorizonSun;
  uniform vec3 uHorizonAway;
  uniform float uBase;
  uniform float uTop;
  uniform float uMist;
  uniform float uWhite;
  uniform vec4 uWakeFrom[${WAKE}]; // each sweep: the camera it came from (xyz) and how strong it is (w, 0 when gone)
  uniform vec4 uWakeA[${WAKE}]; // the beam's direction where the sweep starts (xyz), how far to the cloud tops (w)
  uniform vec4 uWakeB[${WAKE}]; // and where it ends (xyz)
  uniform vec3 uGlow;
  uniform vec4 uEcho[${ECHOES}]; // each echo: its centre (x, z), its age in seconds, its size while it lasts (0 after)
  uniform vec4 uBolt[2]; // each flash (a clicked one, a faint one on its own): its centre inside the cloud (xyz) and
                         // how far its light reaches (w, km)
  uniform vec2 uBoltPower; // how bright each is right now (0 when dark)
  const vec3 BOLT_COLOR = vec3(0.82, 0.84, 1.0);
  varying vec2 vUv;

  const float EXTINCTION = 10.0; // how quickly dense cloud blocks light, per kilometre
  const float MAX_DISTANCE = 45.0;

  float remap(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }
  float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }

  // How dense the cloud is at p, 0 to 1; without detail it's cheaper and softer (for the light steps). A large noise
  // says where the cloud is thick or thin, a smaller one makes the billows, and the higher a point is in the layer,
  // the denser the noise must be: so the tops round into domes instead of ending at a flat ceiling.
  float density(vec3 p, bool detail) {
    float h = (p.y - uBase) / (uTop - uBase);
    if (h <= 0.0 || h >= 1.0) return 0.0;
    vec3 q = p + vec3(0.06, 0.0, 0.015) * uTime;
    float near = length(p - uCamera);
    float shape = texture(tNoise, q * 0.035).r * 0.45 + texture(tNoise, q * 0.11).r * 0.55;
    float d = (shape - mix(0.4, 0.86, h)) * 4.5 * smoothstep(0.0, 0.1, h);
    if (d > 0.0 && detail) {
      vec3 n = texture(tNoise, q * 0.26).gba;
      d -= (n.x * 0.7 + n.y * 0.3) * 0.34 * (0.6 + h);
    }
    if (d <= 0.0) return 0.0;
    // thin out right at the camera, so there's no wall of fog in front of it
    d *= smoothstep(0.02, 0.15, near);
    return clamp(d, 0.0, 1.0);
  }

  // The first screen's mist: thin, broken wisps close around the camera that you partly see through, thinning away as
  // the camera rises (uMist goes to 0). It's lit evenly, without the steps toward the sun, so it costs little and its
  // edges never glow.
  float mistAt(vec3 p) {
    if (uMist <= 0.0) return 0.0;
    float near = length(p - uCamera);
    if (near > 1.7) return 0.0;
    vec3 q = p + vec3(0.06, 0.0, 0.015) * uTime;
    float wisp = smoothstep(0.3, 0.95, texture(tNoise, q * 0.9 + vec3(0.0, uTime * 0.015, 0.0)).g);
    return uMist * wisp * wisp * 0.24 * smoothstep(1.7, 0.1, near) * smoothstep(0.02, 0.15, near);
  }

  // A cloud-wall cut's whiteout: thick cloud all round the camera out to about a kilometre and a half. At uWhite 1
  // nothing beyond it can be seen. x: how dense it is at p; y: how lit, 0 to 1, so it's lumpy, lighter and darker, and
  // the lumps stream past as the camera moves through.
  vec2 whiteAt(vec3 p) {
    if (uWhite <= 0.0) return vec2(0.0);
    float near = length(p - uCamera);
    if (near > 1.5) return vec2(0.0);
    vec3 q = p + vec3(0.0, uTime * 0.02, 0.0);
    float lump = texture(tNoise, q * 2.2).g;
    float shade = texture(tNoise, q * 0.9 + 7.3).b;
    // as thick as it takes for the view to look about uWhite white: half strength, half hidden (the fog's depth along a
    // ray is about 0.7 km at density 1, so this is -ln(1 - uWhite) / (EXTINCTION * 0.7))
    float thick = -log(1.0 - 0.995 * uWhite) / (EXTINCTION * 0.7);
    float d = clamp(thick * (0.55 + 0.45 * lump) * smoothstep(1.5, 0.3, near) * smoothstep(0.02, 0.12, near), 0.0, 1.0);
    return vec2(d, smoothstep(0.25, 0.75, shade * 0.6 + lump * 0.4));
  }

  // How much the wake has thinned the cloud at p: for each sweep, by how close p is to the nearest beam in it (the beam
  // widens with distance, so it's about the same size on screen near or far), with a ragged edge from the noise.
  float thinAt(vec3 p, float wobble) {
    float thin = 0.0;
    for (int i = 0; i < ${WAKE}; i++) {
      vec4 from = uWakeFrom[i];
      if (from.w <= 0.0) continue;
      vec3 v = p - from.xyz;
      vec3 a = uWakeA[i].xyz;
      vec3 ab = uWakeB[i].xyz - a;
      float s = clamp(dot(normalize(v) - a, ab) / max(dot(ab, ab), 1e-8), 0.0, 1.0);
      vec3 beam = normalize(a + ab * s);
      float along = dot(v, beam);
      if (along <= 0.0) continue;
      float x = length(v - beam * along) / (along * ${WAKE_WIDTH});
      float k = smoothstep(1.0, 0.0, x + wobble * 0.35);
      thin += from.w * k * k;
    }
    return min(thin, 1.0);
  }

  // How much echo light reaches p: each echo's three rings, half a second apart, spreading at a steady speed, widening
  // and fading as they go. A far summit's rings are bigger and faster, so they look about the same on screen.
  float echoAt(vec3 p, float wobble) {
    float glow = 0.0;
    for (int i = 0; i < ${ECHOES}; i++) {
      vec4 e = uEcho[i];
      if (e.w <= 0.0) continue;
      float dist = (length(p.xz - e.xy) + wobble * 0.35 * e.w) / e.w;
      for (int k = 0; k < 3; k++) {
        float age = e.z - float(k) * 0.5;
        if (age <= 0.0) continue;
        float width = 0.35 + age * 0.1;
        float fade = exp(-age * 0.38) * (1.0 - float(k) * 0.3) * smoothstep(0.0, 0.25, age);
        float k2 = smoothstep(width, 0.0, abs(dist - age * ${ECHO_SPEED}));
        glow += fade * k2 * k2;
      }
    }
    return glow;
  }

  void main() {
    vec4 v = uInverseProjection * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 viewDir = normalize(v.xyz / v.w);
    vec3 dir = normalize((uCameraWorld * vec4(viewDir, 0.0)).xyz);
    float depth = texture2D(tDepth, vUv).r;
    float sceneT = depth >= 0.99999 ? 1e6 : -perspectiveDepthToViewZ(depth, uNear, uFar) / max(-viewDir.z, 1e-4);

    // where the ray is inside the layer
    float t0 = 0.0;
    float t1 = 1e6;
    if (abs(dir.y) > 1e-5) {
      float a = (uBase - uCamera.y) / dir.y;
      float b = (uTop - uCamera.y) / dir.y;
      t0 = max(min(a, b), 0.0);
      t1 = max(a, b);
    } else if (uCamera.y < uBase || uCamera.y > uTop) {
      t1 = -1.0;
    }
    // the whiteout and the mist are around the camera wherever it is, even above the layer
    if (uWhite > 0.0 || uMist > 0.0) {
      t0 = 0.0;
      t1 = max(t1, 1.7);
    }
    t1 = min(t1, min(sceneT, MAX_DISTANCE));
    if (t1 <= t0) { gl_FragColor = vec4(0.0); return; }

    // whether this ray passes near a flash (most don't, and skip it)
    bool boltOn = false;
    for (int i = 0; i < 2; i++) {
      if (uBoltPower[i] <= 0.0) continue;
      vec3 toBolt = uBolt[i].xyz - uCamera;
      float reach = min(1.0, uBolt[i].w * 2.2 / length(toBolt));
      if (dot(dir, normalize(toBolt)) > sqrt(1.0 - reach * reach)) boltOn = true;
    }

    // whether this ray crosses the cloud tops anywhere near an echo's rings (most don't, and skip them)
    bool echoOn = false;
    if (uCamera.y > uTop && dir.y < 0.0) {
      vec2 a = (uCamera + dir * t0).xz;
      vec2 b = (uCamera + dir * min(t1, (uTop - 1.2 - uCamera.y) / dir.y)).xz;
      for (int i = 0; i < ${ECHOES}; i++) {
        vec4 e = uEcho[i];
        if (e.w <= 0.0) continue;
        vec2 ab = b - a;
        float k = clamp(dot(e.xy - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
        float nearest = length(a + ab * k - e.xy);
        float farthest = max(length(a - e.xy), length(b - e.xy));
        float outer = (e.z * ${ECHO_SPEED} + 1.5) * e.w;
        float inner = ((e.z - 1.0) * ${ECHO_SPEED} - 1.5) * e.w;
        if (nearest < outer && farthest > inner) echoOn = true;
      }
    }

    // whether this ray looks anywhere near a beam of the wake (most don't, and skip it)
    bool wakeOn = false;
    for (int i = 0; i < ${WAKE}; i++) {
      if (uWakeFrom[i].w <= 0.0) continue;
      vec3 ua = normalize(uWakeFrom[i].xyz + uWakeA[i].xyz * uWakeA[i].w - uCamera);
      vec3 uab = normalize(uWakeFrom[i].xyz + uWakeB[i].xyz * uWakeA[i].w - uCamera) - ua;
      float s = clamp(dot(dir - ua, uab) / max(dot(uab, uab), 1e-8), 0.0, 1.0);
      if (dot(dir, normalize(ua + uab * s)) > cos(${WAKE_WIDTH} * 4.0)) wakeOn = true;
    }

    float cosLight = dot(dir, uLight);
    float phase = 0.08 + mix(hg(cosLight, 0.55), hg(cosLight, -0.15), 0.4);
    // Each step samples at an offset point inside it, a different one each frame: fixed sample distances show as
    // stripes where a ray skims a cloud top. The offsets come from blue noise: neighbouring pixels get offsets spread
    // evenly between 0 and 1, never clumped (white noise) or lined up (a hatch), so the grain left is fine and even,
    // and the smoothing over neighbours takes it away. Each frame shifts it by the golden ratio, so over a few frames
    // every pixel tries offsets spread evenly through its steps.
    float jitter = fract(texture2D(tBlue, gl_FragCoord.xy / ${BLUE_NOISE_SIZE}.0).r + uJitterShift);
    float t = t0;
    float transmittance = 1.0;
    vec3 light = vec3(0.0);
    vec3 boltLight = vec3(0.0); // a flash's light, kept apart so the haze dims it less
    float seen = 0.0; // how much cloud the ray saw, and how far away it was on average (for the haze)
    float seenAt = 0.0;
    // where the pointer has passed, the near wisps part
    float push = texture2D(tTrail, vUv).r;
    float stride = 0.0; // the last step through empty air (km); 0 after a step in cloud
    int fine = 0; // steps left at the fine length after going back to find a cloud's edge
    bool found = false; // the edge of the first cloud the ray meets has been found (the one that shows)
    for (int i = 0; i < 80; i++) {
      if (t >= t1 || transmittance < 0.015) break;
      // short steps near the camera, longer far away, so a ray reaches the horizon even from inside the layer
      float dt = 0.035 + t * 0.05;
      vec3 p = uCamera + dir * min(t + dt * jitter, t1);
      float cloud = density(p, true);
      // the wake: the cloud thins away inside it, the thin parts first and the thick hearts of the billows last, so the
      // opening has ragged edges like the cloud's own
      if (wakeOn && cloud > 0.0) cloud = max(0.0, cloud - 1.4 * thinAt(p, texture(tNoise, p * 0.45).g - 0.5));
      vec2 white = whiteAt(p);
      float d = max(cloud, max(mistAt(p), white.x));
      if (push > 0.0) d *= 1.0 - push * 0.92 * smoothstep(1.8, 0.25, t);
      if (d <= 0.002) {
        // empty air: stride on (at the fine length, just after going back)
        stride = fine > 0 ? dt : dt * 1.7;
        if (fine > 0) fine--;
        t += stride;
        continue;
      }
      // Out of a long stride through empty air into the first cloud: the stride may have gone most of a step past
      // the cloud's edge, which shows as thin sheets where the tops should be. Go back over it and come in at the fine
      // length (once a ray: the first cloud it meets is the one that shows, and doing it at every gap costs too much).
      if (stride > dt * 1.2 && !found) {
        t = max(t0, t - stride);
        stride = 0.0;
        fine = 2;
        found = true;
        continue;
      }
      stride = 0.0;
      // the main light reaching p (the sun, then the moon): a few steps toward it, each longer than the last, over a
      // kilometre (mist alone skips them); once the sun has set, none below the earth's shadow. Far off, where the
      // cloud is mostly haze, fewer and longer steps cover the same kilometre: it's most of the march's work
      float sun = 0.85;
      if (cloud > 0.002) {
        int steps = t < 10.0 ? 4 : t < 20.0 ? 2 : 1;
        float total = float(steps * (steps + 1)) * 0.5;
        float shade = 0.0;
        float lt = 0.0;
        for (int j = 1; j <= 4; j++) {
          if (j > steps) break;
          float ls = float(j) / total;
          lt += ls;
          shade += density(p + uLight * lt, false) * ls;
        }
        sun = exp(-shade * EXTINCTION * 0.8);
      }
      sun = mix(sun, 0.85, uWhite); // deep in a cut's cloud the light is even all round, as inside a real cloud
      sun *= smoothstep(uLitAbove - 0.35, uLitAbove + 0.35, p.y);
      {
        float sigma = d * EXTINCTION;
        float powder = 1.0 - exp(-sigma * 0.6);
        float h = clamp((p.y - uBase) / (uTop - uBase), 0.0, 1.0);
        vec3 ambient = mix(uHorizonAway * 0.45, mix(uHorizonSun, uZenith, 0.5) * 0.9, h);
        vec3 lit = uLightColor * sun * phase * 9.0 * mix(0.55, 1.0, powder) + ambient * (0.45 + 0.65 * h);
        if (white.x > cloud) lit *= 0.45 + 1.1 * white.y; // the whiteout's lumps, lighter and darker
        if (echoOn && cloud > 0.002) {
          float wobble = texture(tNoise, p * 0.45).g - 0.5;
          float glow = echoAt(p, wobble) * 2.8;
          // like light through a gap in higher cloud: it catches the tops of the billows and leaves the hollows
          // between them dark, so the cloud's own shape shows instead of a flat patch
          float tops = smoothstep(0.12, 0.78, h);
          lit += uGlow * min(glow, 3.0) * tops * mix(0.35, 1.0, powder);
        }
        float bolt = 0.0;
        if (boltOn && cloud > 0.002) {
          // light from deep inside the cloud: brightest near the flash, and dimmed by how much cloud lies between the
          // flash and p (three samples along the way), so it gets out where the cloud is thin and the thick billows
          // stay dark against it
          for (int i = 0; i < 2; i++) {
            if (uBoltPower[i] <= 0.0) continue;
            vec3 d = (p - uBolt[i].xyz) / uBolt[i].w;
            float near = exp(-dot(d, d) * 1.6);
            if (near < 0.01) continue;
            vec3 toFlash = uBolt[i].xyz - p;
            float thick = 0.0;
            for (int j = 1; j <= 3; j++) thick += density(p + toFlash * (float(j) * 0.25), false);
            thick *= length(toFlash) * 0.25;
            bolt += uBoltPower[i] * near * exp(-thick * EXTINCTION * 0.45);
          }
        }
        float pass_ = exp(-sigma * dt);
        float share = transmittance * (1.0 - pass_);
        light += lit * share;
        boltLight += BOLT_COLOR * bolt * 9.0 * share;
        seen += share;
        seenAt += share * t;
        transmittance *= pass_;
      }
      t += dt;
    }
    // far cloud fades into the haze of the horizon, by how far away the cloud the ray saw was
    float far = 1.0 - exp(-(seen > 0.0 ? seenAt / seen : t0) * 0.035);
    float sunSide = max(dot(normalize(dir.xz + 1e-5), normalize(uSun.xz)), 0.0);
    vec3 haze = mix(uHorizonAway, uHorizonSun, sunSide * sunSide);
    light = mix(light, haze * (1.0 - transmittance), far);
    light += boltLight * (1.0 - 0.5 * far);
    gl_FragColor = vec4(light, 1.0 - transmittance);
  }
`

// How far away the scene is at uv (km), read from its depth; far away for the sky. For the smoothing and the stretch
// to full size: pixels at much the same distance belong together, ones at another don't (a mountain's edge).
const distanceGlsl = /* glsl */ `
  float distanceAt(vec2 uv) {
    float d = texture2D(tDepth, uv).r;
    return d >= 0.99999 ? 1e4 : -perspectiveDepthToViewZ(d, uNear, uFar);
  }
  // how much a pixel at \`there\` counts for one at \`here\`: fully at the same distance, not at all a tenth further off
  float sameDepth(float here, float there) {
    float k = (there - here) / (0.05 * min(here, there) + 0.05);
    return exp(-k * k);
  }
`

// Each frame's clouds, smoothed before they're blended into the last few: an average of the 13 pixels within two of
// each one (a diamond), nearer ones counting more, leaving out neighbours at another depth. This takes the step offsets' grain away
// in every frame, so the clouds look the same moving as standing still (when moving, the blending over frames has
// little to work with), and it gives them their soft look.
const denoiseShader = /* glsl */ `
  #include <packing>
  uniform sampler2D tCurrent;
  uniform sampler2D tDepth;
  uniform vec2 uTexel;
  uniform float uNear;
  uniform float uFar;
  varying vec2 vUv;
  ${distanceGlsl}
  void main() {
    float here = distanceAt(vUv);
    vec4 sum = vec4(0.0);
    float weights = 0.0;
    for (int y = -2; y <= 2; y++)
      for (int x = -2; x <= 2; x++) {
        if (abs(x) + abs(y) > 2) continue;
        vec2 uv = vUv + vec2(float(x), float(y)) * uTexel;
        float w = exp(-float(x * x + y * y) / 4.5) * sameDepth(here, distanceAt(uv));
        sum += texture2D(tCurrent, uv) * w;
        weights += w;
      }
    gl_FragColor = sum / weights;
  }
`

// Each new (smoothed) frame is blended into the last few, so what's left of the step offsets' grain averages out. Each pixel's ray is followed out to about where its cloud is (the sea's surface below the
// camera, or a couple of kilometres when inside the clouds) and that point is looked up where the previous frame saw
// it; the old value is held within the range of the new one's neighbours, so nothing smears or ghosts.
const blendShader = /* glsl */ `
  uniform sampler2D tCurrent;
  uniform sampler2D tHistory;
  uniform float uKeep;
  uniform vec2 uTexel;
  uniform mat4 uInverseProjection;
  uniform mat4 uCameraWorld;
  uniform vec3 uCamera;
  uniform mat4 uPreviousViewProjection;
  uniform float uSurface;
  varying vec2 vUv;
  void main() {
    vec4 current = texture2D(tCurrent, vUv);
    vec4 v = uInverseProjection * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 dir = normalize((uCameraWorld * vec4(normalize(v.xyz / v.w), 0.0)).xyz);
    float distance_ = uCamera.y > uSurface && dir.y < -0.01 ? clamp((uSurface - uCamera.y) / dir.y, 0.5, 45.0) : 2.5;
    vec4 before = uPreviousViewProjection * vec4(uCamera + dir * distance_, 1.0);
    vec2 then = before.xy / before.w * 0.5 + 0.5;
    vec4 low = current;
    vec4 high = current;
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        vec4 n = texture2D(tCurrent, vUv + vec2(float(x), float(y)) * uTexel);
        low = min(low, n);
        high = max(high, n);
      }
    vec4 history = clamp(texture2D(tHistory, then), low, high);
    bool inside = all(greaterThanEqual(then, vec2(0.0))) && all(lessThanEqual(then, vec2(1.0)));
    gl_FragColor = mix(current, history, inside ? uKeep : 0.0);
  }
`

// The clouds over the scene. They were drawn at half size; a plain stretch back to full size would let them bleed over a
// mountain's edge (and show its half-size steps), so each pixel takes the four nearest half-size ones by how close
// they are, and by how close their depth is to its own.
const compositeShader = /* glsl */ `
  #include <packing>
  uniform sampler2D tScene;
  uniform sampler2D tClouds;
  uniform sampler2D tDepth;
  uniform vec2 uLowSize; // the half-size picture's size in pixels
  uniform float uNear;
  uniform float uFar;
  uniform float uSpace; // the finale's climb into space: the cloud sea fades out
  varying vec2 vUv;
  ${distanceGlsl}
  void main() {
    vec4 scene = texture2D(tScene, vUv);
    vec2 p = vUv * uLowSize - 0.5;
    vec2 corner = floor(p);
    vec2 f = p - corner;
    float here = distanceAt(vUv);
    vec4 sum = vec4(0.0);
    float weights = 0.0;
    for (int j = 0; j < 2; j++)
      for (int i = 0; i < 2; i++) {
        vec2 uv = (corner + vec2(float(i), float(j)) + 0.5) / uLowSize;
        float near = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
        float w = near * (sameDepth(here, distanceAt(uv)) + 0.001);
        sum += texture2D(tClouds, uv) * w;
        weights += w;
      }
    vec4 clouds = sum / weights * (1.0 - uSpace);
    gl_FragColor = vec4(scene.rgb * (1.0 - clouds.a) + clouds.rgb, 1.0);
  }
`

export class CloudPass extends Pass {
  private readonly march: ShaderMaterial
  private readonly denoise: ShaderMaterial
  private readonly composite: ShaderMaterial
  private readonly blend: ShaderMaterial
  private readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  private readonly smoothed = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  private readonly blue: DataTexture
  private history = [new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }), new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })]
  private readonly lastViewProjection = new Matrix4()
  private fresh = true
  private readonly trailData = new Uint8Array(TRAIL_W * TRAIL_H)
  private readonly trail = new DataTexture(this.trailData, TRAIL_W, TRAIL_H, RedFormat)
  private lastPointer: { x: number; y: number } | null = null
  private trailAlive = false
  // the wake: each sweep's camera, the beam's direction at its start and end, the distance to the cloud tops and its
  // birth time; the beam's direction when the last sweep ended; and where the pointer moved to since the last frame
  private readonly sweeps = Array.from({ length: WAKE }, () => ({ from: new Vector3(), a: new Vector3(), b: new Vector3(), reach: 0, born: -1e9 }))
  private lastBeam: Vector3 | null = null
  private wakeNext = 0
  private moved: { x: number; y: number } | null = null
  private readonly echoes = Array.from({ length: ECHOES }, () => ({ x: 0, z: 0, size: 1, born: -1e9 }))
  private echoNext = 0
  // the two flashes: a clicked one and a faint one on its own; where, how wide, how bright at its peak, and when
  private readonly bolts = [0, 1].map(() => ({ at: new Vector3(), radius: 1, power: 0, born: -1e9 }))
  private readonly ray = new Vector3()
  private readonly eye = new Vector3()
  private readonly view: PerspectiveCamera
  private frame = 0
  // the world's clock, in seconds: the clouds drift with it
  time = 0
  // the first screen's mist around the camera, 1 to 0 (and the mist streaming past in a cloud-wall cut)
  mist = 0
  // a cloud-wall cut's whiteout, 0 to 1
  white = 0
  private resolution = SCALE
  private full = { width: 1, height: 1 }

  constructor(view: PerspectiveCamera, noise: Texture) {
    super('CloudPass')
    this.view = view
    this.needsDepthTexture = true
    this.blue = new DataTexture(Uint8Array.from(atob(BLUE_NOISE), (c) => c.charCodeAt(0)), BLUE_NOISE_SIZE, BLUE_NOISE_SIZE, RedFormat)
    this.blue.magFilter = this.blue.minFilter = NearestFilter
    this.blue.wrapS = this.blue.wrapT = RepeatWrapping
    this.blue.needsUpdate = true
    this.march = new ShaderMaterial({
      vertexShader,
      fragmentShader: marchShader,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tNoise: { value: noise },
        tDepth: { value: null },
        tTrail: { value: null },
        tBlue: { value: this.blue },
        uJitterShift: { value: 0 },
        uInverseProjection: { value: new Matrix4() },
        uCameraWorld: { value: new Matrix4() },
        uCamera: { value: new Vector3() },
        uNear: { value: 0.1 },
        uFar: { value: 100 },
        uTime: { value: 0 },
        uFrame: { value: 0 },
        uSun: { value: SUN_DIR },
        uLight: { value: LIGHT_DIR },
        uLightColor: { value: LIGHT_COLOR },
        uLitAbove: LIT_ABOVE,
        uZenith: { value: SKY_ZENITH },
        uHorizonSun: { value: SKY_HORIZON_SUN },
        uHorizonAway: { value: SKY_HORIZON_AWAY },
        uBase: { value: CLOUD_BASE },
        uTop: { value: CLOUD_TOP },
        uMist: { value: 0 },
        uWhite: { value: 0 },
        uWakeFrom: { value: Array.from({ length: WAKE }, () => new Vector4()) },
        uWakeA: { value: Array.from({ length: WAKE }, () => new Vector4()) },
        uWakeB: { value: Array.from({ length: WAKE }, () => new Vector4()) },
        uEcho: { value: Array.from({ length: ECHOES }, () => new Vector4()) },
        uBolt: { value: [new Vector4(), new Vector4()] },
        uBoltPower: { value: new Vector2() },
        uGlow: { value: new Color() },
      },
    })
    this.denoise = new ShaderMaterial({
      vertexShader,
      fragmentShader: denoiseShader,
      depthTest: false,
      depthWrite: false,
      uniforms: { tCurrent: { value: this.target.texture }, tDepth: { value: null }, uTexel: { value: new Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 100 } },
    })
    this.composite = new ShaderMaterial({
      vertexShader,
      fragmentShader: compositeShader,
      depthTest: false,
      depthWrite: false,
      uniforms: { tScene: { value: null }, tClouds: { value: null }, tDepth: { value: null }, uLowSize: { value: new Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 100 }, uSpace: SPACE },
    })
    this.blend = new ShaderMaterial({
      vertexShader,
      fragmentShader: blendShader,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tCurrent: { value: this.smoothed.texture },
        tHistory: { value: null },
        uKeep: { value: 0 },
        uTexel: { value: new Vector2(1, 1) },
        uInverseProjection: { value: new Matrix4() },
        uCameraWorld: { value: new Matrix4() },
        uCamera: { value: new Vector3() },
        uPreviousViewProjection: { value: new Matrix4() },
        uSurface: { value: CLOUD_TOP - 0.6 },
      },
    })
    this.trail.magFilter = this.trail.minFilter = LinearFilter
    this.march.uniforms.tTrail.value = this.trail
    this.fullscreenMaterial = this.march
  }

  // The pointer at (x, y), 0 to 1 from the top left: stamps a soft spot along the way from where it last was.
  pointer(x: number, y: number) {
    const from = this.lastPointer ?? { x, y }
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / (TRAIL_RADIUS * 0.4)))
    for (let i = 1; i <= steps; i++) this.stamp(from.x + ((x - from.x) * i) / steps, from.y + ((y - from.y) * i) / steps)
    this.lastPointer = { x, y }
    this.moved = { x, y }
  }

  pointerLeft() {
    this.lastPointer = null
    this.lastBeam = null
  }

  // Sweeps the beam from where the pointer last was to where it is now, if the camera is above the clouds and the
  // pointer has turned the beam far enough; a big jump starts afresh. Run each frame, with the camera where it's drawn.
  private dropWake() {
    const at = this.moved
    this.moved = null
    if (!at) return
    this.eye.setFromMatrixPosition(this.view.matrixWorld)
    if (this.eye.y <= CLOUD_TOP) return
    this.ray.set(at.x * 2 - 1, 1 - at.y * 2, 0.5).unproject(this.view).sub(this.eye).normalize()
    if (this.ray.y >= -1e-3) return
    const t = (WAKE_HEIGHT - this.eye.y) / this.ray.y
    if (t > 40) return
    const turned = this.lastBeam ? this.lastBeam.angleTo(this.ray) : Infinity
    if (turned < WAKE_STEP) return
    const sweep = this.sweeps[this.wakeNext]
    this.wakeNext = (this.wakeNext + 1) % WAKE
    sweep.from.copy(this.eye)
    sweep.a.copy(this.lastBeam && turned < WAKE_JUMP ? this.lastBeam : this.ray)
    sweep.b.copy(this.ray)
    sweep.reach = t
    sweep.born = this.time
    this.lastBeam = this.ray.clone()
  }

  // How much the clouds cover the screen at (x, y), 0 to 1 from the top left: 0 clear, 1 solid cloud, as last drawn.
  // Read back from the graphics card without waiting for it, so the answer comes a frame or so later; 0 if the
  // card can't be read from.
  async coverAt(renderer: WebGLRenderer, x: number, y: number): Promise<number> {
    const target = this.history[0]
    const px = Math.min(target.width - 1, Math.max(0, Math.floor(x * target.width)))
    const py = Math.min(target.height - 1, Math.max(0, Math.floor((1 - y) * target.height)))
    const pixel = new Uint16Array(4)
    try {
      await renderer.readRenderTargetPixelsAsync(target, px, py, 1, 1, pixel)
    } catch {
      return 0
    }
    return DataUtils.fromHalfFloat(pixel[3])
  }

  // An echo from the summit at (x, z), `distance` km from the camera: replaces the oldest if three are already
  // spreading. Beyond 12 km the rings grow with the distance.
  echo(x: number, z: number, distance: number) {
    const echo = this.echoes[this.echoNext]
    this.echoNext = (this.echoNext + 1) % ECHOES
    echo.x = x
    echo.z = z
    echo.size = Math.max(1, distance / 12)
    echo.born = this.time
  }

  // A flash inside the cloud at `at` (km), `distance` km from the camera: a clicked one (not within BOLT_GAP of the
  // last; false if it was too soon) or a faint one on its own. Its light reaches further for a far cloud, so it shows.
  bolt(at: Vector3, distance: number, faint: boolean): boolean {
    const bolt = this.bolts[faint ? 1 : 0]
    if (!faint && this.time - bolt.born < BOLT_GAP) return false
    bolt.at.copy(at)
    bolt.radius = Math.max(1.4, distance * 0.07)
    bolt.power = faint ? 0.35 : 1
    bolt.born = this.time
    return true
  }

  // A flash's brightness over time: a quick flash, a weaker second flicker a third of a second later, then dark. Two
  // flashes, under a second apart, never more: well under the three a second that can set off seizures.
  private updateBolts() {
    const power = this.march.uniforms.uBoltPower.value as Vector2
    const centre = this.march.uniforms.uBolt.value as Vector4[]
    const pulse = (t: number, height: number) => (t < 0 ? 0 : height * Math.min(1, t / 0.03) * Math.exp(-t / 0.13))
    this.bolts.forEach((bolt, i) => {
      const t = this.time - bolt.born
      const now = t < 0 || t > 1.2 ? 0 : bolt.power * (pulse(t, 1) + pulse(t - 0.34, 0.55))
      power.setComponent(i, now > 0.01 ? now : 0)
      centre[i].set(bolt.at.x - WIND.x * t, bolt.at.y, bolt.at.z - WIND.z * t, bolt.radius)
    })
  }

  private updateEchoes() {
    const uniforms = this.march.uniforms.uEcho.value as Vector4[]
    this.echoes.forEach((echo, i) => {
      const age = this.time - echo.born
      uniforms[i].set(echo.x - WIND.x * age, echo.z - WIND.z * age, age, age >= 0 && age < ECHO_LIFE ? echo.size : 0)
    })
  }

  // each sweep's strength: thinning the cloud over a moment, held a little, then fading as it fills back in; carried
  // along with the drifting clouds
  private updateWake() {
    const from = this.march.uniforms.uWakeFrom.value as Vector4[]
    const a = this.march.uniforms.uWakeA.value as Vector4[]
    const b = this.march.uniforms.uWakeB.value as Vector4[]
    this.sweeps.forEach((sweep, i) => {
      const age = this.time - sweep.born
      const strength = age < 0 || age > WAKE_LIFE ? 0 : Math.min(1, age / WAKE_IN) * Math.min(1, (WAKE_LIFE - age) / (WAKE_LIFE - 1.2))
      from[i].set(sweep.from.x - WIND.x * age, sweep.from.y, sweep.from.z - WIND.z * age, strength * strength * (3 - 2 * strength))
      a[i].set(sweep.a.x, sweep.a.y, sweep.a.z, sweep.reach)
      b[i].set(sweep.b.x, sweep.b.y, sweep.b.z, 0)
    })
  }

  private stamp(x: number, y: number) {
    const r = TRAIL_RADIUS * TRAIL_W
    const cx = x * TRAIL_W
    const cy = (1 - y) * TRAIL_H // the texture's rows run bottom to top
    for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(TRAIL_H - 1, Math.ceil(cy + r)); j++) {
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(TRAIL_W - 1, Math.ceil(cx + r)); i++) {
        const k = 1 - Math.hypot(i + 0.5 - cx, j + 0.5 - cy) / r
        if (k > 0) this.trailData[j * TRAIL_W + i] = Math.max(this.trailData[j * TRAIL_W + i], Math.round(255 * k * k * (3 - 2 * k)))
      }
    }
    this.trailAlive = true
  }

  override setDepthTexture(depthTexture: Texture | DepthTexture) {
    for (const material of [this.march, this.denoise, this.composite]) material.uniforms.tDepth.value = depthTexture
  }

  // What share of the screen's resolution the clouds are drawn at: SCALE at full quality, less when frames run long
  // (index.ts decides).
  setResolution(share: number) {
    if (share === this.resolution) return
    this.resolution = share
    this.setSize(this.full.width, this.full.height)
  }

  override setSize(width: number, height: number) {
    this.full = { width, height }
    const w = Math.max(1, Math.round(width * this.resolution))
    const h = Math.max(1, Math.round(height * this.resolution))
    for (const t of [this.target, this.smoothed, ...this.history]) t.setSize(w, h)
    this.blend.uniforms.uTexel.value.set(1 / w, 1 / h)
    this.denoise.uniforms.uTexel.value.set(1 / w, 1 / h)
    this.composite.uniforms.uLowSize.value.set(w, h)
    this.fresh = true
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget | null, outputBuffer: WebGLRenderTarget | null) {
    const u = this.march.uniforms
    u.uInverseProjection.value.copy(this.view.projectionMatrixInverse)
    u.uCameraWorld.value.copy(this.view.matrixWorld)
    u.uCamera.value.setFromMatrixPosition(this.view.matrixWorld)
    u.uNear.value = this.view.near
    u.uFar.value = this.view.far
    u.uTime.value = this.time
    u.uJitterShift.value = (this.frame * 0.6180339887) % 1 // the golden ratio: each frame's shift lands in the biggest gap left
    u.uFrame.value = this.frame++
    for (const material of [this.denoise, this.composite]) {
      material.uniforms.uNear.value = this.view.near
      material.uniforms.uFar.value = this.view.far
    }
    u.uMist.value = this.mist
    u.uWhite.value = this.white
    u.uGlow.value.lerpColors(GLOW_DAY, GLOW_NIGHT, NIGHT.value)
    this.dropWake()
    this.updateWake()
    this.updateEchoes()
    this.updateBolts()
    if (this.trailAlive) {
      let any = false
      for (let i = 0; i < this.trailData.length; i++) {
        const v = Math.floor(this.trailData[i] * TRAIL_FADE)
        this.trailData[i] = v
        if (v) any = true
      }
      this.trailAlive = any
      this.trail.needsUpdate = true
    }
    this.fullscreenMaterial = this.march
    renderer.setRenderTarget(this.target)
    renderer.render(this.scene, this.camera)
    this.fullscreenMaterial = this.denoise
    renderer.setRenderTarget(this.smoothed)
    renderer.render(this.scene, this.camera)
    const b = this.blend.uniforms
    b.uInverseProjection.value.copy(this.view.projectionMatrixInverse)
    b.uCameraWorld.value.copy(this.view.matrixWorld)
    b.uCamera.value.setFromMatrixPosition(this.view.matrixWorld)
    b.uPreviousViewProjection.value.copy(this.lastViewProjection)
    b.uKeep.value = this.fresh ? 0 : 0.88
    this.fresh = false
    this.lastViewProjection.multiplyMatrices(this.view.projectionMatrix, this.view.matrixWorldInverse)
    const [previous, next] = this.history
    this.blend.uniforms.tHistory.value = previous.texture
    this.fullscreenMaterial = this.blend
    renderer.setRenderTarget(next)
    renderer.render(this.scene, this.camera)
    this.history = [next, previous]
    this.composite.uniforms.tClouds.value = next.texture
    this.composite.uniforms.tScene.value = inputBuffer?.texture ?? null
    this.fullscreenMaterial = this.composite
    renderer.setRenderTarget(this.renderToScreen ? null : outputBuffer)
    renderer.render(this.scene, this.camera)
  }

  override dispose() {
    this.march.dispose()
    this.denoise.dispose()
    this.smoothed.dispose()
    this.blue.dispose()
    this.composite.dispose()
    this.blend.dispose()
    this.trail.dispose()
    this.target.dispose()
    for (const t of this.history) t.dispose()
    super.dispose()
  }
}
