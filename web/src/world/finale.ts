// The finale's timing, shared by the camera (rig.ts) and the globe (globe.ts). f runs from 0 (the last stop, over the
// moonlit range) to 1. A point of light lifts off Everest's summit and hangs there, and the camera climbs away from it,
// from 10 km out to 25,000. The camera keeps the horizon where it was in the view, tilting down only as far as the
// horizon sinks (the higher you are, the further below level the Earth's edge is), so the climb reads as rising, not
// looking around. High up, where only stars and dark ground slide past, it turns slowly to face north; then it looks
// down on the whole Earth, north up, India in the middle (at LAND). The light is one point on the Himalaya by then, and
// more points come up across India, each in its own place: people talking face to face, everywhere.

import { MathUtils } from 'three'

import { direction, EARTH_RADIUS, place } from './geo'

export const FINAL_DISTANCE = 31000 // km from the Earth's centre: the whole Earth fills about two thirds of the view
export const LAND = 0.8 // the camera has arrived; after it, the points of light come up across India
const CLIMB = 0.04 // the climb starts here
const RAMP = 0.25 // the share of the climb spent speeding up at the start, and slowing down at the end

// where the light lifts off: Everest's summit
export const SUMMIT = place(27.988, 86.925, 8.85)

// how high the camera is (km above sea level) at f, starting from `start` (the last stop's height): it grows by the
// same factor for every bit of scroll, so the climb feels steady from 10 km out to 25,000
export function cameraHeight(f: number, start: number) {
  const s = glide((f - CLIMB) / (LAND - CLIMB))
  return start * Math.pow((FINAL_DISTANCE - EARTH_RADIUS) / start, s)
}

// 0 to 1 at a steady pace, speeding up smoothly over the first RAMP of the way and slowing over the last
function glide(x: number) {
  const t = MathUtils.clamp(x, 0, 1)
  const pace = 1 / (1 - RAMP)
  if (t < RAMP) return (pace * t * t) / (2 * RAMP)
  if (t > 1 - RAMP) return 1 - (pace * (1 - t) ** 2) / (2 * RAMP)
  return pace * (t - RAMP / 2)
}

// how far below level the Earth's edge is from `height` km up (radians)
export function horizonDip(height: number) {
  return Math.acos(EARTH_RADIUS / (EARTH_RADIUS + height))
}

// the middle of India: what faces the camera at the end
export const INDIA = direction(22.5, 79)
// at India: the world directions of west and north, for placing the Earth beside the page's text
export const INDIA_WEST = direction(22.5, 78).sub(direction(22.5, 80)).normalize()
export const INDIA_NORTH = direction(23.5, 79).sub(direction(21.5, 79)).normalize()
