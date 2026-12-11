// Where places on the real Earth are in the world's kilometres. The world's ground (y = 0) is sea level around
// Everest, +x east, -z north; the globe is placed so that its surface touches that ground at Everest, the same way
// up, so the mountains and the globe line up when the camera climbs from one to the other.

import { Vector3 } from 'three'

export const EARTH_RADIUS = 6371 // km

// Everest's summit, on the globe and in the world (its place on the height map)
const EVEREST = { lat: 27.988, lon: 86.925, x: -8.5, z: 0.7 }
export const EVEREST_TOP = new Vector3(EVEREST.x, 8.85, EVEREST.z)

export const EARTH_CENTRE = new Vector3(EVEREST.x, -EARTH_RADIUS, EVEREST.z)

const RAD = Math.PI / 180
// Everest's east, up and north, as directions from the Earth's centre (x toward 0° longitude, z toward the North Pole)
const lat0 = EVEREST.lat * RAD
const lon0 = EVEREST.lon * RAD
const EAST = new Vector3(-Math.sin(lon0), Math.cos(lon0), 0)
const UP = new Vector3(Math.cos(lat0) * Math.cos(lon0), Math.cos(lat0) * Math.sin(lon0), Math.sin(lat0))
const NORTH = new Vector3(-Math.sin(lat0) * Math.cos(lon0), -Math.sin(lat0) * Math.sin(lon0), Math.cos(lat0))
// the same three as rows, for the shaders (from the world's directions back to latitude and longitude)
export const EARTH_AXES = { east: EAST, up: UP, north: NORTH }

const e = new Vector3()
// the world direction, from the Earth's centre, of the point at latitude `lat` and longitude `lon` (degrees)
export function direction(lat: number, lon: number, out = new Vector3()) {
  const la = lat * RAD
  const lo = lon * RAD
  e.set(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la))
  return out.set(e.dot(EAST), e.dot(UP), -e.dot(NORTH))
}

// the world position of the point at latitude `lat`, longitude `lon`, `height` km above sea level
export function place(lat: number, lon: number, height: number, out = new Vector3()) {
  return direction(lat, lon, out).multiplyScalar(EARTH_RADIUS + height).add(EARTH_CENTRE)
}

// the world direction of the North Pole from the Earth's centre: "up" when the whole Earth is in view
export const POLE = direction(90, 0)

// how high above sea level a world position is, on the globe
export function altitude(at: Vector3) {
  return at.distanceTo(EARTH_CENTRE) - EARTH_RADIUS
}
