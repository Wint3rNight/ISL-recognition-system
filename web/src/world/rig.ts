// The camera's path. The rise: progress 0 is inside the cloud layer, looking a little up; 1 is above it, looking out
// over the sea of clouds at the range. The journey (0 to 1 across the stops) carries on from there: the camera circles
// the Everest massif from the south round to the west, always facing it, so the peaks stay in view. At the start the
// low sun lights them from the side; by the end the sun is behind the camera, the peaks are lit pink by the last light
// and the sky behind them shows the dusk's pink and blue. It climbs a little on the way.

import { Vector3, type PerspectiveCamera } from 'three'

// south of the mountains (the terrain ends at 34.5 km), facing the highest massif
const FROM = { at: new Vector3(-6, 6.3, 38), look: new Vector3(-8.6, 7.2, 0) }
const TO = { at: new Vector3(-6, 8.6, 40), look: new Vector3(-8.6, 5.9, 0) }

// the journey: the massif it circles, the angle around it (degrees from south, toward east), the distance and height
const MASSIF = new Vector3(-8.6, 6.1, 0.5)
const ANGLE = { from: 3.8, to: -82 }
const DISTANCE = { from: 39.6, to: 35 }
const HEIGHT = { from: 8.6, to: 9.5 }
export const OFFSET = -11 // degrees: the camera looks a little left of the massif, so it sits right of the text
// on tall screens (phones) the text sits low instead: by the end of the rise and on the journey the camera looks this
// much lower (km), which lifts the peaks into the top half, and it looks straight at the massif
const TALL_DROP = 6

const ease = (t: number) => t * t * (3 - 2 * t)
const radians = (degrees: number) => (degrees * Math.PI) / 180

export interface Rig {
  // places the camera along the rise and then the journey; `sway` is a small offset (the drift and the pointer's
  // lean), in kilometres
  set(progress: number, journey: number, sway?: { x: number; y: number }): void
  // the field of view for the screen's shape: wide screens see more of the range, tall ones more sky and cloud
  fit(aspect: number): void
}

export function createRig(camera: PerspectiveCamera): Rig {
  const at = new Vector3()
  const look = new Vector3()
  let tall = false
  return {
    set(progress, journey, sway = { x: 0, y: 0 }) {
      const j = Math.min(Math.max(journey, 0), 1)
      if (j <= 0) {
        const t = ease(Math.min(Math.max(progress, 0), 1))
        at.lerpVectors(FROM.at, TO.at, t)
        look.lerpVectors(FROM.look, TO.look, t)
        if (tall) look.y -= TALL_DROP * t
      } else {
        // blend in over the first stretch, so the rise's last view and the journey's first one meet
        const angle = radians(ANGLE.from + (ANGLE.to - ANGLE.from) * j)
        const distance = DISTANCE.from + (DISTANCE.to - DISTANCE.from) * j
        at.set(MASSIF.x + Math.sin(angle) * distance, HEIGHT.from + (HEIGHT.to - HEIGHT.from) * ease(j), MASSIF.z + Math.cos(angle) * distance)
        const toward = Math.atan2(MASSIF.x - at.x, MASSIF.z - at.z) + radians(tall ? 0 : OFFSET) * Math.min(1, j * 6)
        const reach = Math.hypot(MASSIF.x - at.x, MASSIF.z - at.z)
        look.set(at.x + Math.sin(toward) * reach, MASSIF.y - (tall ? TALL_DROP : 0), at.z + Math.cos(toward) * reach)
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
