// The camera's path. The rise: progress 0 is inside the cloud layer, looking a little up; 1 is above it, looking out
// over the sea of clouds at the range. The journey (0 to 1 across the stops) carries on from there as three shots,
// each a few stops long, joined by two cloud-wall cuts: between those stops the camera dives into the cloud sea, the
// view goes white, it jumps somewhere else while nothing can be seen, and rises out of the clouds into the next shot.
// Like a film cut hidden in a cloud. Scrolling back goes back through the same cloud.
//
//   Translate, Talk: the Everest massif from the south, then skimming low over the cloud tops toward it
//   (cut)
//   Dictionary, Learn: Makalu up close across a cloud-filled valley, lit red by the setting sun; then climbing high
//   for the whole range
//   (cut)
//   Play, Community, How it works: Everest from the west at blue hour and into the night, the moon rising over the
//   range, climbing at the end
//
// Then the finale (0 to 1, finale.ts): no cut this time but one unbroken climb away from Everest until the whole Earth
// is in view.

import { Matrix4, Quaternion, Vector3, type PerspectiveCamera } from 'three'

import { cameraHeight, FINAL_DISTANCE, horizonDip, INDIA, INDIA_NORTH, INDIA_WEST, LAND } from './finale'
import { EARTH_CENTRE, EARTH_RADIUS, POLE } from './geo'
import { CLOUD_TOP } from './look'

// south of the mountains (the terrain ends at 34.5 km), facing the highest massif
const FROM = { at: new Vector3(-6, 6.3, 38), look: new Vector3(-8.6, 7.2, 0) }
const TO = { at: new Vector3(-6, 8.6, 40), look: new Vector3(-8.6, 5.9, 0) }

const EVEREST = new Vector3(-8.6, 6.1, 0.5)
const MAKALU = new Vector3(8, 6.6, 10)

// One view per journey stop: where the camera is and what it faces (km). On wide screens it turns OFFSET degrees to
// the left of that (times `turn`, where a stop needs more), so the view sits right of the text.
const STOPS = [
  { at: new Vector3(-6, 8.6, 40), focus: EVEREST }, // Translate: where the rise ends
  { at: new Vector3(-5.4, 8, 29), focus: new Vector3(-8.6, 6.9, 0.5) }, // Talk: lower, closer, over the cloud tops
  { at: new Vector3(-2, 7.7, 22), focus: MAKALU, turn: -0.6 }, // Dictionary: out of the cloud wall, Makalu across the valley
  { at: new Vector3(-6, 11, 38), focus: new Vector3(-1, 5.6, 5) }, // Learn: high, the whole range
  { at: new Vector3(-29, 7.8, 7), focus: new Vector3(-8.6, 6.9, 0.5) }, // Play: out of the clouds west of Everest
  { at: new Vector3(-35, 8.5, 6.5), focus: new Vector3(-8.6, 6.4, 0.5) }, // Community
  { at: new Vector3(-43, 9.8, 5.4), focus: EVEREST }, // How it works: higher, the moon over the range
]
// the stops after which the camera dives into the cloud sea and comes out at the next stop's place
const CUTS = new Set([1, 3])
const DIVE_TO = 5.6 // km: how deep into the cloud layer it goes (its top is at 7)
const DIVE_AHEAD = 3.5 // km it flies forward on the way in, and on the way out
const VEIL = CLOUD_TOP + 0.5 // km: it first drops to just above the cloud tops, then sinks slowly through the deck
const DROP = 0.3 // the share of each half of a cut spent getting down to VEIL (or back up from it)

export const OFFSET = -11 // degrees: the camera looks a little left of the massif, so it sits right of the text
// on tall screens (phones) the text sits low instead: by the end of the rise and on the journey the camera looks this
// much lower (km), which lifts the peaks into the top half, and it looks straight at the massif
const TALL_DROP = 6

const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1)
const ease = (t: number) => t * t * (3 - 2 * t)
const easeIn = (t: number) => t * t
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)
const radians = (degrees: number) => (degrees * Math.PI) / 180
const smoothstep = (edge0: number, edge1: number, x: number) => ease(clamp01((x - edge0) / (edge1 - edge0)))

export interface Rig {
  // places the camera along the rise and then the journey; `sway` is a small offset (the drift and the pointer's
  // lean), in kilometres
  set(progress: number, journey: number, sway?: { x: number; y: number }, finale?: number): void
  // the field of view for the screen's shape: wide screens see more of the range, tall ones more sky and cloud
  fit(aspect: number): void
  // in a cloud-wall cut: how white the view is, 0 to 1 (1 while the camera jumps), and how much mist streams past
  readonly white: number
  readonly mist: number
}

export function createRig(camera: PerspectiveCamera): Rig {
  const at = new Vector3()
  const look = new Vector3()
  let tall = false
  let white = 0
  let mist = 0

  // the camera at journey stop k, facing its focus (turned left by `turn` times OFFSET)
  const a = new Vector3()
  const b = new Vector3()
  const la = new Vector3()
  const lb = new Vector3()
  // The finale (finale.ts). The camera climbs with the horizon held where it was in the last stop's view, tilting down
  // only as far as the horizon sinks below level as it climbs, so the mountains fall away and the Earth's edge curves
  // under it without the view swinging about. High up it turns slowly from facing east to facing north, so that when
  // it ends looking straight down, north is up. At the very end it turns a few degrees more, to put the Earth beside
  // the page's text (right of it on wide screens, above it on tall ones).
  const start = new Vector3()
  const startLook = new Vector3()
  const ground = new Vector3()
  const up = new Vector3()
  const north = new Vector3()
  const east = new Vector3()
  const forward = new Vector3()
  const viewUp = new Vector3()
  const right = new Vector3()
  const aim = new Vector3()
  const toward = new Vector3()
  const basis = new Matrix4()
  const ending = new Quaternion()
  const SKY_UP = new Vector3(0, 1, 0)
  const TURN = [0.24, 0.58] // the turn to the north (about 40 to 4,000 km up)
  const SETTLE = [0.6, LAND] // the last few degrees, to put the Earth beside the text
  const END_EDGE = Math.asin(EARTH_RADIUS / FINAL_DISTANCE) // at the end the Earth's edge is this far from its middle

  // the direction at heading `heading` (from north toward east) and `pitch` above level, in the frame set up by
  // frame() (radians)
  const along = (heading: number, pitch: number, out: Vector3) =>
    out
      .copy(north)
      .multiplyScalar(Math.cos(heading))
      .addScaledVector(east, Math.sin(heading))
      .multiplyScalar(Math.cos(pitch))
      .addScaledVector(up, Math.sin(pitch))
  // up, north and east at the camera; "up" starts as the flat world's up (as on the journey) and turns into the
  // real one (away from the Earth's centre) over the first part of the climb
  function frame(f: number) {
    up.copy(at).sub(EARTH_CENTRE).normalize()
    up.lerpVectors(SKY_UP, up, smoothstep(0, 0.25, f)).normalize()
    north.copy(POLE).addScaledVector(up, -POLE.dot(up)).normalize()
    east.crossVectors(north, up)
  }

  function climb(f: number, sway: { x: number; y: number }) {
    view(STOPS.length - 1, 1, start, startLook)
    const from = start.clone().sub(EARTH_CENTRE)
    const startHeight = from.length() - EARTH_RADIUS
    from.normalize()

    // the last stop's heading and pitch, and how far above the middle of the view the horizon was there
    at.copy(start)
    frame(0)
    toward.copy(startLook).sub(start).normalize()
    const heading0 = Math.atan2(toward.dot(east), toward.dot(north))
    const pitch0 = Math.asin(toward.dot(up))
    const edge0 = -horizonDip(startHeight) - pitch0

    // where the camera is: climbing, and drifting over to above the middle of India
    ground.copy(from).lerp(INDIA, smoothstep(0.3, 0.8, f)).normalize()
    const height = cameraHeight(f, startHeight)
    at.copy(ground).multiplyScalar(EARTH_RADIUS + height).add(EARTH_CENTRE)
    frame(f)

    // which way it faces: the heading turns to north; the pitch keeps the horizon at the same place in the view (it
    // moves up toward the top as the camera nears the end, where it looks straight down on the Earth)
    const headingAt = (t: number) => heading0 * (1 - smoothstep(TURN[0], TURN[1], t))
    const heading = headingAt(f)
    const edge = edge0 + (END_EDGE - edge0) * smoothstep(0.35, LAND, f)
    const pitch = -horizonDip(height) - edge
    along(heading, pitch, forward)
    along(heading, pitch + Math.PI / 2, viewUp)
    right.crossVectors(forward, viewUp)
    basis.makeBasis(right, viewUp, forward.negate())
    camera.quaternion.setFromRotationMatrix(basis)
    // the last few degrees: facing a point beside the Earth's middle, north up
    const settle = smoothstep(SETTLE[0], SETTLE[1], f)
    if (settle > 0) {
      aim.copy(EARTH_CENTRE)
      if (tall) aim.addScaledVector(INDIA_NORTH, -EARTH_RADIUS * 0.75)
      else aim.addScaledVector(INDIA_WEST, EARTH_RADIUS * 0.62)
      forward.copy(aim).sub(at).normalize()
      right.crossVectors(forward, POLE).normalize()
      viewUp.crossVectors(right, forward)
      basis.makeBasis(right, viewUp, forward.negate())
      ending.setFromRotationMatrix(basis)
      camera.quaternion.slerp(ending, settle)
    }
    // the pointer's lean, from the journey, fades out as the climb starts
    const lean = 1 - smoothstep(0, 0.06, f)
    camera.position.set(at.x + sway.x * lean, at.y + sway.y * lean, at.z)
  }

  function view(k: number, turn: number, pos: Vector3, toward: Vector3) {
    const stop = STOPS[k]
    pos.copy(stop.at)
    const angle = Math.atan2(stop.focus.x - stop.at.x, stop.focus.z - stop.at.z) + radians(tall ? 0 : OFFSET) * turn * (stop.turn ?? 1)
    const reach = Math.hypot(stop.focus.x - stop.at.x, stop.focus.z - stop.at.z)
    toward.set(stop.at.x + Math.sin(angle) * reach, stop.focus.y - (tall ? TALL_DROP : 0), stop.at.z + Math.cos(angle) * reach)
  }
  // a point inside the cloud layer DIVE_AHEAD km on from a stop's view (`way` 1), facing down into the cloud; or back
  // from it (`way` -1), facing up out of it
  const ahead = new Vector3()
  function inCloud(pos: Vector3, toward: Vector3, way: number, outPos: Vector3, outLook: Vector3) {
    ahead.copy(toward).sub(pos).setY(0).normalize()
    outPos.copy(pos).addScaledVector(ahead, DIVE_AHEAD * way).setY(DIVE_TO)
    outLook.copy(outPos).addScaledVector(ahead, 3).setY(DIVE_TO + (way > 0 ? -1.6 : 1.2))
  }

  return {
    get white() {
      return white
    },
    get mist() {
      return mist
    },
    set(progress, journey, sway = { x: 0, y: 0 }, finale = 0) {
      white = 0
      mist = 0
      if (finale > 0) {
        climb(finale, sway)
        return
      }
      const j = clamp01(journey)
      if (j <= 0) {
        const t = ease(clamp01(progress))
        at.lerpVectors(FROM.at, TO.at, t)
        look.lerpVectors(FROM.look, TO.look, t)
        if (tall) look.y -= TALL_DROP * t
      } else {
        const x = j * (STOPS.length - 1)
        const k = Math.min(Math.floor(x), STOPS.length - 2)
        const s = x - k
        // the turn to the side of the text comes in over the first stretch, so the rise's last view and the
        // journey's first one meet
        const turn = k === 0 ? 0 : 1
        if (!CUTS.has(k)) {
          view(k, turn, a, la)
          view(k + 1, 1, b, lb)
          const t = ease(s)
          at.lerpVectors(a, b, t)
          look.lerpVectors(la, lb, t)
        } else {
          // A cut. The page's scroll is eased, fastest half-way, which is just where the cloud is; so through a cut
          // the camera goes at the scroll's own pace (this undoes the easing), and the cloud closes in and opens up
          // gradually instead of all at once.
          const pace = 0.5 - Math.sin(Math.asin(1 - 2 * s) / 3)
          if (pace < 0.5) {
            // in: forward, down to just above the cloud tops, then sinking slowly through the deck as the view
            // thickens to white
            const u = pace / 0.5
            view(k, turn, a, la)
            inCloud(a, la, 1, b, lb)
            at.lerpVectors(a, b, easeIn(u))
            at.y = u < DROP ? a.y + (VEIL - a.y) * ease(u / DROP) : VEIL + (DIVE_TO - VEIL) * ((u - DROP) / (1 - DROP))
            look.lerpVectors(la, lb, ease(u))
          } else {
            // out at the next stop's place: rising slowly through the deck as the view clears, then up to the stop,
            // slowing as it arrives
            const u = (pace - 0.5) / 0.5
            view(k + 1, 1, b, lb)
            inCloud(b, lb, -1, a, la)
            at.lerpVectors(a, b, easeOut(u))
            at.y = u < 1 - DROP ? DIVE_TO + (VEIL - DIVE_TO) * (u / (1 - DROP)) : VEIL + (b.y - VEIL) * ease((u - 1 + DROP) / DROP)
            look.lerpVectors(la, lb, ease(u))
          }
          // the white is the cloud deck itself: a thin veil just above the cloud tops, complete a kilometre into
          // them, so it's full while the camera jumps (at DIVE_TO); wisps stream past from well above
          white = smoothstep(CLOUD_TOP + 0.4, CLOUD_TOP - 1, at.y)
          mist = smoothstep(CLOUD_TOP + 1.3, CLOUD_TOP + 0.2, at.y)
        }
      }
      camera.position.set(at.x + sway.x, at.y + sway.y, at.z)
      camera.lookAt(look.x + sway.x * 0.5, look.y + sway.y * 0.5, look.z)
    },
    fit(aspect) {
      tall = aspect < 1
      camera.fov = aspect >= 1 ? 34 : 58
      camera.near = 0.02
      camera.far = 140
      camera.updateProjectionMatrix()
    },
  }
}
