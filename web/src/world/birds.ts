// A few big birds gliding into the valley, like the cranes and vultures that ride the Himalaya's valley winds (about
// 35 km/h; a little larger than life, 3 m wings, so they read). They rise into view from just below the screen, right
// of the cards, about 130 m from the camera, and cross up and to the right toward a valley in the range, further away
// as they go (about 550 m by the end), so they slow and shrink on screen. Wings held out with a few slow beats now and
// then, weaving and rocking a little the way soaring birds keep adjusting, until they're specks and fade. A hidden thing on top: move the mouse slowly near them and they turn to follow it,
// circling it while it stays; sweep it through them fast (or tap them) and they scatter, then gather and glide on.
//
// They're drawn in a scene of their own after the clouds (post.ts), so the half-size cloud layer can't wash out their
// thin wings; nothing comes between them and the camera, as they fly well above the cloud tops. The camera's small
// sway (its drift and its lean toward the mouse, tens of metres) is passed to follow(): the flock moves with it, or
// this close it would swing them across the screen whenever the mouse moved.

import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Scene,
  ShaderMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three'

import { LIGHT_COLOR, LIGHT_DIR, SKY_HORIZON_SUN, SKY_ZENITH } from './look'

const MOST = 6 // birds in a group, at most
const SIZE = 0.0019 // the model is in metres with 1.6 m wings; this makes them 3 m, in km
const SPEED = 0.0095 // km/s: about 35 km/h, gliding
const NEAR = 0.13 // km from the camera where they come in
const FAR = 0.55 // km from the camera where they're headed
const GONE = 0.62 // km: by here they're specks; they shrink away over the last stretch before it
const TURN = 1.2 // radians a second the leader can turn at most
const CLIMB = 0.15 // the steepest they climb
const DIVE = 0.3 // and dive (gliders lose height easily)
const CEILING = 0.025 // km below the camera's height they always stay: on screen that keeps them down in the valley,
// below the mountains' tops
const BEAT = 1.8 // wingbeats a second when they flap
const SLOW = 0.12 // the mouse moving slower than this (screen heights a second) near them, they follow it; a mouse
const STILL = 0.01 // that isn't moving at all (just left there) doesn't count
const FAST = 0.6 // faster than this through them, they scatter
const NOTICE = 0.12 // radians: how near the mouse has to be to the leader for them to notice it
const REACH = 0.07 // radians: how near a bird the mouse has to pass to scare it
const FOLLOW_FOR = 20 // s: then they lose interest and glide on
const CIRCLE = 0.012 // km: the radius they circle the mouse at
const SCATTER = 1.6 // s with no formation after a scare
// how fast a bird can go, as a share of gliding speed: never slower than this (it would stall), up to this to catch up
// with the others, and up to this in a scare's burst
const SLOWEST = 0.7
const CATCH_UP = 1.35
const BURST = 2.2
const PULL = 0.003 // km/s²: the most a bird changes its velocity by in a second (about 3 m/s²), more in a scare
const PULL_SCARED = 0.008
const TRAIL_STEP = 0.05 // s between the points kept of the leader's path, which the others follow
const TRAIL = 120 // points kept: 6 s of path

// The goose, in metres, facing +z with its wings along x. The body and neck are two crossed strips (flat one way,
// upright the other) so they show from any side; each wing is two panels, so it bends as it beats. aWing is 0 on the
// body and goes out to 1 at the wing tips.
function gooseGeometry() {
  const position: number[] = []
  const normal: number[] = []
  const wing: number[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], w: number[]) => {
    for (const [p, k] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]] as const) {
      position.push(...p)
      normal.push(...n)
      wing.push(w[k])
    }
  }
  // along the body from the tail to the beak: where (z) and how wide (half, x)
  const z = [-0.48, -0.3, 0, 0.25, 0.36, 0.75, 0.84, 0.98]
  const half = [0, 0.07, 0.1, 0.08, 0.035, 0.028, 0.045, 0]
  for (let k = 0; k < z.length - 1; k++) {
    const [h0, h1] = [half[k], half[k + 1]]
    quad([-h0, 0, z[k]], [h0, 0, z[k]], [h1, 0, z[k + 1]], [-h1, 0, z[k + 1]], [0, 1, 0], [0, 0, 0, 0])
    quad([0, -h0 * 0.8, z[k]], [0, h0 * 0.8, z[k]], [0, h1 * 0.8, z[k + 1]], [0, -h1 * 0.8, z[k + 1]], [1, 0, 0], [0, 0, 0, 0])
  }
  for (const side of [1, -1]) {
    // root, middle and tip of the wing: leading and trailing edge, swept back a little toward the tip
    const edge = [
      [0.08, 0.2, -0.08],
      [0.45, 0.12, -0.12],
      [0.8, -0.02, -0.16],
    ]
    for (let k = 0; k < 2; k++) {
      const [x0, lead0, trail0] = edge[k]
      const [x1, lead1, trail1] = edge[k + 1]
      const [w0, w1] = [x0 / 0.8, x1 / 0.8]
      quad([side * x0, 0, lead0], [side * x1, 0, lead1], [side * x1, 0, trail1], [side * x0, 0, trail0], [0, 1, 0], [w0, w1, w1, w0])
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  geometry.setAttribute('aWing', new Float32BufferAttribute(wing, 1))
  return geometry
}


const vertexShader = /* glsl */ `
  attribute float aWing;
  attribute vec2 aFlap; // each goose's wingbeat: x its phase (radians), y how hard it's flapping (0 gliding, 1 flapping)
  varying vec3 vNormal;
  void main() {
    vec3 p = position;
    vec3 n = normal;
    float beat = sin(aFlap.x) * aFlap.y;
    if (aWing > 0.0) {
      // the wing swings up and down about the body, the tip further than the root, so it bends; gliding, it's held
      // out a little raised
      float side = sign(p.x);
      float r = abs(p.x);
      float angle = (0.62 * beat + 0.1) * (0.7 + 0.6 * aWing);
      p.x = side * r * cos(angle);
      p.y += r * sin(angle);
      n = vec3(-side * sin(angle), cos(angle), 0.0);
    }
    p.y -= 0.035 * beat; // the body rises as the wings come down
    mat4 model = modelMatrix * instanceMatrix;
    vNormal = normalize(mat3(model) * n);
    gl_Position = projectionMatrix * viewMatrix * model * vec4(p, 1.0);
  }
`

// a pale grey goose: lit by the low sun on the side facing it, by the deep blue sky from above and by the glow off
// the sunlit cloud sea from below
const fragmentShader = /* glsl */ `
  uniform vec3 uLight;
  uniform vec3 uLightColor;
  uniform vec3 uZenith;
  uniform vec3 uBelow;
  varying vec3 vNormal;
  void main() {
    vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 around = mix(uBelow * 0.42, uZenith * 0.7, n.y * 0.5 + 0.5);
    vec3 col = vec3(0.42, 0.4, 0.38) * (around + uLightColor * max(dot(n, uLight), 0.0) * 0.8);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

export interface Pointer {
  // 0 to 1 from the top left of the screen
  x: number
  y: number
  // screen heights a second
  speed: number
}

export interface Birds {
  readonly scene: Scene
  // a flock is on its way
  readonly flying: boolean
  // a group rises into view from below the screen, left of the middle, and glides off into the range
  launch(camera: PerspectiveCamera): void
  // the camera's sway this frame (km, sideways and up), which the flock moves with
  follow(x: number, y: number): void
  // before each frame (dt in seconds); pointer: the mouse, or null when it isn't over the page
  update(dt: number, camera: PerspectiveCamera, pointer: Pointer | null): void
  // a click or tap at (x, y), 0 to 1 from the top left: if it's on the flock, they scatter (true)
  startle(camera: PerspectiveCamera, x: number, y: number): boolean
  // gone at once (reduced motion turned on)
  stop(): void
  dispose(): void
}

interface Goose {
  at: Vector3
  velocity: Vector3
  // its place behind the leader: how far back along the leader's path (km) and how far to one side of it
  back: number
  side: number
  seed: number
  flap: number // wingbeat phase
  beat: number // wingbeats a second
  strength: number // how hard it's flapping, eased: 0 gliding, 1 flapping
  burst: number // s left of its current few beats
  rest: number // s until its next few beats
  bank: number // its lean into the turn, eased
  facing: Vector3 // the way it faced last frame, for how fast it's turning
}

export function createBirds(): Birds {
  const scene = new Scene()
  const geometry = gooseGeometry()
  const flaps = new Float32Array(MOST * 2)
  const flapAttribute = new InstancedBufferAttribute(flaps, 2)
  geometry.setAttribute('aFlap', flapAttribute)
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: DoubleSide,
    uniforms: {
      uLight: { value: LIGHT_DIR },
      uLightColor: { value: LIGHT_COLOR },
      uZenith: { value: SKY_ZENITH },
      uBelow: { value: SKY_HORIZON_SUN },
    },
  })
  const mesh = new InstancedMesh(geometry, material, MOST)
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)

  const geese: Goose[] = Array.from({ length: MOST }, () => ({
    at: new Vector3(),
    velocity: new Vector3(),
    back: 0,
    side: 0,
    seed: 0,
    flap: 0,
    beat: BEAT,
    strength: 0,
    burst: 0,
    rest: 0,
    bank: 0,
    facing: new Vector3(0, 0, 1),
  }))
  // the leader's path, newest first, a point every TRAIL_STEP s: the others fly along it a moment behind, so they
  // follow it smoothly through its turns instead of being swung round with it
  const trail = Array.from({ length: TRAIL }, () => new Vector3())
  let trailHead = 0
  let trailClock = 0
  let count = 0
  let flying = false
  let age = 0
  const heading = new Vector3() // where the leader is flying
  const away = new Vector3() // the way it set off: down the valley
  const goal = new Vector3() // the place it glides for, well down the valley: knocked off course, it turns back for it
  let startY = 0 // km: the height they set off at; their glide's height after that is startY + away.y * SPEED * age
  let weave = 0 // a seed for its gentle side-to-side
  let following = 0 // s spent following the mouse (0: not following)
  let noticed = 0 // s the mouse has moved slowly near the flock
  const centre = new Vector3() // the point they circle, eased after the mouse
  let scared = 0 // s left of the scatter
  let calm = 99 // s since the last scatter ended: they close up again over a couple of seconds
  const lastMouse = { x: 0, y: 0, ok: false } // last frame's mouse, for the line it moved along

  // scratch
  const v = new Vector3()
  const w = new Vector3()
  const ray = new Vector3()
  const target = new Vector3()
  const wanted = new Vector3()
  const pathAt = new Vector3()
  const pathNext = new Vector3()
  const forward = new Vector3()
  const across = new Vector3()
  const up = new Vector3()
  const right = new Vector3()
  const matrix = new Matrix4()
  const UP = new Vector3(0, 1, 0)
  // where the camera would be without its sway: everything about the flock is worked out from here
  const eye = new Vector3()
  const toEye = (camera: PerspectiveCamera) => eye.copy(camera.position).sub(scene.position)
  // where it was when they set off: how far they've flown from there is what fades them (if the camera moves on, they
  // just slide out of view)
  const origin = new Vector3()

  // the point at `depth` km along the line of sight through screen point (x, y) in -1..1
  const along = (camera: PerspectiveCamera, x: number, y: number, far: number, out: Vector3) =>
    out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(far).add(toEye(camera))
  const sight = (camera: PerspectiveCamera, x: number, y: number, out = ray) => out.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position).normalize()
  // the angle between the line of sight `dir` and a bird
  const off = (g: Goose, dir: Vector3) => Math.acos(Math.min(1, w.copy(g.at).sub(eye).normalize().dot(dir)))

  // The point they circle: where the mouse's line of sight comes down (or up) to the leader's own height, so they
  // stay level, as gliders do, and on screen it's right under the mouse; kept between 80 and 700 m off. A line of
  // sight that never reaches that height (looking up at the sky above them) takes the leader's distance instead.
  function under(dir: Vector3, out: Vector3) {
    const drop = geese[0].at.y - eye.y
    let far = Math.abs(dir.y) > 1e-4 ? drop / dir.y : -1
    if (far <= 0) far = geese[0].at.distanceTo(eye)
    return out.copy(dir).multiplyScalar(MathUtils.clamp(far, 0.08, 0.7)).add(eye)
  }

  let spread = 0 // km: how far the furthest bird is from its place behind the leader (last frame)

  // keeps a bird's speed to what a bird can do (see SLOWEST, CATCH_UP, BURST), and below the ceiling
  function limit(g: Goose) {
    const speed = g.velocity.length()
    const top = SPEED * (scared > 0 ? BURST : CATCH_UP)
    if (speed > top) g.velocity.multiplyScalar(top / speed)
    else if (speed < SPEED * SLOWEST && speed > 1e-6) g.velocity.multiplyScalar((SPEED * SLOWEST) / speed)
    if (g.at.y > eye.y - CEILING) g.velocity.y = Math.min(g.velocity.y, -0.001)
  }

  // where the leader was `delay` s ago, read off its path
  function past(delay: number, out: Vector3) {
    const k = Math.min(TRAIL - 1.001, delay / TRAIL_STEP)
    const i = Math.floor(k)
    const a = trail[(trailHead + i) % TRAIL]
    const b = trail[(trailHead + i + 1) % TRAIL]
    return out.lerpVectors(a, b, k - i)
  }

  function scatter(from: Vector3) {
    scared = SCATTER
    calm = 0
    following = 0
    noticed = 0
    // the middle of the flock, so each bird can break away from the others as well as from the mouse
    target.set(0, 0, 0)
    for (let i = 0; i < count; i++) target.add(geese[i].at)
    target.divideScalar(count)
    for (let i = 0; i < count; i++) {
      const g = geese[i]
      // a burst away from the line of sight that came through them and away from the middle of the flock, lifting a
      // little, beating hard at once: about twice their gliding speed, each a little its own way
      w.copy(g.at).sub(eye)
      v.copy(from).multiplyScalar(w.dot(from)).sub(w).negate()
      v.y = 0
      if (v.lengthSq() < 1e-12) v.set(Math.random() - 0.5, 0, Math.random() - 0.5)
      v.normalize().multiplyScalar(0.7)
      w.copy(g.at).sub(target)
      w.y = 0
      if (w.lengthSq() > 1e-12) v.addScaledVector(w.normalize(), 0.8)
      v.addScaledVector(UP, 0.15 + Math.random() * 0.15)
      v.add(w.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(0.6)).normalize()
      g.velocity.addScaledVector(v, 0.015 + Math.random() * 0.007)
      g.beat = BEAT * (2 + Math.random() * 0.5)
      g.strength = 1
      g.burst = SCATTER + Math.random()
    }
  }

  return {
    scene,
    get flying() {
      return flying
    },
    follow(x, y) {
      scene.position.set(x, y, 0)
    },
    launch(camera) {
      count = 3 + Math.floor(Math.random() * (MOST - 2))
      // in from just below the screen, right of the cards, near; out toward a valley right of the middle, further off
      const start = along(camera, -0.35 + Math.random() * 0.15, -1.2, NEAR * (0.9 + Math.random() * 0.2), new Vector3())
      const end = along(camera, 0.2 + Math.random() * 0.25, -0.08 + Math.random() * 0.12, FAR, target)
      away.copy(end).sub(start).normalize()
      goal.copy(start).addScaledVector(away, 1.2)
      heading.copy(away)
      origin.copy(eye)
      startY = start.y
      weave = Math.random() * 100
      // the path so far: a straight line back from the start, so the others begin in their places
      trailHead = 0
      trailClock = 0
      for (let k = 0; k < TRAIL; k++) trail[k].copy(start).addScaledVector(away, -SPEED * TRAIL_STEP * k)
      right.crossVectors(away, UP).normalize()
      // a loose group: the leader in front, the rest strung out behind it, to either side, several metres apart
      const lean = Math.random() < 0.5 ? 1 : -1
      for (let i = 0; i < count; i++) {
        const g = geese[i]
        const rank = Math.ceil(i / 2)
        g.side = i === 0 ? 0 : (i % 2 === 1 ? lean : -lean) * (rank * 0.006 + Math.random() * 0.003)
        g.back = i === 0 ? 0 : rank * 0.006 + Math.random() * 0.004
        g.seed = Math.random() * 100
        g.flap = Math.random() * Math.PI * 2
        g.beat = BEAT * (0.9 + Math.random() * 0.2)
        g.strength = 0
        g.burst = 0
        g.rest = 1 + Math.random() * 6
        g.bank = 0
        g.at.copy(start).addScaledVector(away, -g.back).addScaledVector(right, g.side)
        g.velocity.copy(away).multiplyScalar(SPEED)
        g.facing.copy(away)
      }
      mesh.count = count
      mesh.visible = true
      flying = true
      age = 0
      following = 0
      noticed = 0
      scared = 0
      calm = 99
      lastMouse.ok = false
    },
    update(dt, camera, pointer) {
      if (!flying) return
      dt = Math.min(dt, 0.05)
      age += dt
      toEye(camera)
      const leader = geese[0]
      if (scared > 0) scared = Math.max(0, scared - dt)
      else calm += dt

      // the mouse: moving slowly near them, they follow it; sweeping through them, they scatter. A fast mouse is
      // checked all along the line it moved since the last frame, so it can't jump over a bird.
      if (pointer) {
        sight(camera, pointer.x, pointer.y)
        if (scared === 0 && pointer.speed > FAST && lastMouse.ok) {
          let hit = false
          for (let step = 0; step <= 4 && !hit; step++) {
            const t = step / 4
            sight(camera, lastMouse.x + (pointer.x - lastMouse.x) * t, lastMouse.y + (pointer.y - lastMouse.y) * t, target)
            for (let i = 0; i < count && !hit; i++) hit = off(geese[i], target) < REACH
          }
          if (hit) scatter(ray)
        }
        const angle = off(leader, ray)
        if (scared > 0) {
          // no following while they're scared
        } else if (following > 0) {
          following += dt
          if (angle > 0.4 || following > FOLLOW_FOR) following = 0
        } else if (pointer.speed < SLOW && pointer.speed > STILL && angle < NOTICE) {
          noticed += dt
          if (noticed > 0.35) {
            following = dt
            under(ray, centre)
          }
        } else noticed = 0
        Object.assign(lastMouse, { x: pointer.x, y: pointer.y, ok: true })
      } else {
        following = 0
        noticed = 0
        lastMouse.ok = false
      }

      // Where the leader wants to go. Following: a smooth pull that points at the mouse from far off and along a
      // circle round it close in (inward outside the circle, outward inside it), so it never switches abruptly.
      // Otherwise down the valley, weaving a little.
      if (following > 0) {
        centre.lerp(under(ray, target), 1 - Math.exp(-dt * 4))
        v.copy(centre).sub(leader.at)
        const gap = v.length()
        const inward = v.divideScalar(Math.max(gap, 1e-6))
        across.crossVectors(UP, inward).normalize() // along the circle
        wanted.copy(across).addScaledVector(inward, MathUtils.clamp((1.5 * (gap - CIRCLE)) / CIRCLE, -1, 3)).normalize()
      } else {
        wanted.copy(goal).sub(leader.at).normalize().applyAxisAngle(UP, Math.sin(age * 0.3 + weave) * 0.3)
      }
      // ease the heading toward it, no faster than a big bird can turn
      const turn = Math.acos(MathUtils.clamp(heading.dot(wanted), -1, 1))
      if (turn > 1e-4) heading.lerp(wanted, Math.min(1 - Math.exp(-dt * 2.5), (TURN * dt) / turn)).normalize()
      // Height, steered on its own: back to where their glide down the valley would have them (after a scare, say),
      // and never above the ceiling. 20 m too high, it dives at about a tenth of its speed.
      const glideY = Math.min(startY + away.y * SPEED * age, eye.y - CEILING)
      const climb = MathUtils.clamp(away.y + (glideY - leader.at.y) * 6, -DIVE, CLIMB)
      const flat = Math.hypot(heading.x, heading.z)
      if (flat > 1e-6) heading.set((heading.x / flat) * Math.sqrt(1 - climb * climb), climb, (heading.z / flat) * Math.sqrt(1 - climb * climb))

      // the leader: its own heading at gliding speed (a burst after a scare, easing back), a little slower while the
      // others are strung out, so they can catch up
      const wait = 1 - 0.25 * MathUtils.smoothstep(spread, 0.004, 0.02)
      leader.velocity.lerp(w.copy(heading).multiplyScalar(SPEED * (following > 0 ? 0.85 : 1) * wait), 1 - Math.exp(-dt * (scared > 0 ? 1 : 2.5)))
      limit(leader)
      leader.at.addScaledVector(leader.velocity, dt)
      // keep its path
      trailClock += dt
      while (trailClock >= TRAIL_STEP) {
        trailClock -= TRAIL_STEP
        trailHead = (trailHead + TRAIL - 1) % TRAIL
        trail[trailHead].copy(leader.at)
      }
      trail[trailHead].copy(leader.at)

      // the others: each flies to its spot on the leader's path a moment behind it, a little to one side of the path
      // there (loosely after a scare, closing up again after)
      const hold = scared > 0 ? 0.05 : Math.min(1, 0.05 + calm / 2.5)
      spread = 0
      for (let i = 1; i < count; i++) {
        const g = geese[i]
        const delay = g.back / SPEED
        past(delay, pathAt)
        past(delay + 0.1, pathNext)
        right.subVectors(pathAt, pathNext) // the way the path went there
        const pathSpeed = right.length() / 0.1
        right.cross(UP).normalize()
        target.copy(pathAt).addScaledVector(right, g.side).addScaledVector(UP, Math.sin(age * 0.6 + g.seed) * 0.0005)
        v.subVectors(pathAt, pathNext).normalize().multiplyScalar(pathSpeed) // how the path was moving there
        spread = Math.max(spread, target.distanceTo(g.at))
        w.copy(target).sub(g.at).multiplyScalar(2.2 * hold)
        w.addScaledVector(v.sub(g.velocity), 2.6 * hold)
        // a bird can only change its velocity so fast
        const most = scared > 0 ? PULL_SCARED : PULL
        if (w.length() > most) w.setLength(most)
        g.velocity.addScaledVector(w, dt)
        // in a scare, the burst eases back toward gliding speed
        if (scared > 0) g.velocity.lerp(v.copy(g.velocity).setLength(SPEED), 1 - Math.exp(-dt * 0.9))
        limit(g)
        g.at.addScaledVector(g.velocity, dt)
      }

      for (let i = 0; i < count; i++) {
        const g = geese[i]
        // mostly gliding; now and then a few beats (more often while circling the mouse, hard after a scare)
        if (g.burst > 0) g.burst -= dt
        else if ((g.rest -= dt) <= 0) {
          g.burst = 1.2 + Math.random() * 0.8
          g.rest = (following > 0 ? 2 : 6) + Math.random() * 6
        }
        g.strength += ((g.burst > 0 ? 1 : 0) - g.strength) * (1 - Math.exp(-dt * 3))
        if (scared === 0) g.beat += (BEAT * (0.9 + ((g.seed * 7) % 1) * 0.2) - g.beat) * (1 - Math.exp(-dt * 0.8))
        g.flap += dt * Math.PI * 2 * g.beat
        flaps[i * 2] = g.flap
        flaps[i * 2 + 1] = g.strength

        // face where it's flying. It leans into turns the way a bird really does (the tighter and faster the turn,
        // the more), eased so it doesn't twitch, plus a slow rock of its own while gliding.
        forward.copy(g.velocity).normalize()
        if (!Number.isFinite(forward.x) || forward.lengthSq() < 0.5) forward.copy(heading)
        up.copy(UP).addScaledVector(forward, -forward.y).normalize()
        across.crossVectors(up, forward).normalize() // toward its left
        const turning = w.subVectors(forward, g.facing).dot(across) / Math.max(dt, 1e-4) // radians a second, to its left
        g.facing.copy(forward)
        const lean = Math.atan((g.velocity.length() * 1000 * turning) / 9.81)
        g.bank += (MathUtils.clamp(lean, -0.8, 0.8) - g.bank) * (1 - Math.exp(-dt * 3))
        const rock = Math.sin(age * 0.4 + g.seed) * 0.2 * (1 - g.strength * 0.6)
        up.addScaledVector(across, Math.tan(g.bank + rock)).normalize()
        across.crossVectors(up, forward).normalize()
        up.crossVectors(forward, across)
        // far off it shrinks away, the way it'd fade into the haze
        const size = SIZE * (1 - MathUtils.smoothstep(g.at.distanceTo(origin), GONE * 0.75, GONE))
        matrix.makeBasis(across, up, forward).scale(w.setScalar(size)).setPosition(g.at)
        mesh.setMatrixAt(i, matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
      flapAttribute.needsUpdate = true

      // gone once they're specks far down the valley, or off the screen (the camera moved on) and not coming back
      w.copy(leader.at).add(scene.position).project(camera)
      // (only counts once the camera has really moved on: scared birds can dip off the edge and come back)
      const offScreen = (w.z > 1 || Math.abs(w.x) > 1.8 || Math.abs(w.y) > 1.8) && eye.distanceTo(origin) > 0.3
      const far = geese.slice(0, count).every((g) => g.at.distanceTo(origin) > GONE)
      if (far || (offScreen && following === 0 && age > 4) || age > 120) {
        flying = false
        mesh.visible = false
      }
    },
    startle(camera, x, y) {
      if (!flying) return false
      sight(camera, x, y)
      toEye(camera)
      for (let i = 0; i < count; i++) {
        if (off(geese[i], ray) < REACH) {
          scatter(ray)
          return true
        }
      }
      return false
    },
    stop() {
      flying = false
      mesh.visible = false
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}
