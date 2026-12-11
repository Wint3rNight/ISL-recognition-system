// The evening's light and the world's layout, shared by the sky, the mountains and the clouds. Distances are in
// kilometres: +y is up, -z is north, +x is east.
//
// The light objects below are shared by every material, so setEvening() changes them all at once. Across the journey
// the sun sets: golden at the first stop, red on the horizon at the third, just gone at the fourth (only the summits
// still lit, pink), blue hour at the fifth, then night with the moon up and the stars out. There's one main light: the
// sun, then the moon. It hands over at the blue hour, when it's at zero, so the swap can't be seen.

import { Color, MathUtils, Vector3 } from 'three'

// one look per journey stop: the sun's height (degrees), its colour in the sky, the main light on the world (colour and
// strength), the height (km) above which that light still reaches, the sky's colours, how strong the Belt of Venus is,
// and how far into the night it is (stars and moon)
interface Key {
  sun: number
  glow: [string, number]
  light: [string, number]
  litAbove: number
  zenith: string
  horizonSun: string
  horizonAway: string
  belt: number
  night: number
}
const KEYS: Key[] = [
  // golden hour
  { sun: 6.3, glow: ['#ffb880', 1], light: ['#ffb880', 1], litAbove: -10, zenith: '#1a2c58', horizonSun: '#f2b183', horizonAway: '#9a9ac4', belt: 0, night: 0 },
  // lower and more orange
  { sun: 3.4, glow: ['#ff9c62', 1], light: ['#ff9a5c', 0.95], litAbove: -10, zenith: '#172752', horizonSun: '#f49862', horizonAway: '#8c88b8', belt: 0.2, night: 0 },
  // on the horizon, red
  { sun: 0.7, glow: ['#ff6a3a', 1], light: ['#ff6438', 0.78], litAbove: -10, zenith: '#131f48', horizonSun: '#ef6d3e', horizonAway: '#7c72a4', belt: 0.6, night: 0 },
  // just set: the earth's shadow has climbed the range and only the summits catch the last pink light
  { sun: -1.6, glow: ['#ff5a46', 0.45], light: ['#ff7a86', 0.42], litAbove: 7.4, zenith: '#0f1a40', horizonSun: '#d8684e', horizonAway: '#8a78a6', belt: 1, night: 0 },
  // blue hour: no direct light at all, just the sky
  { sun: -4.6, glow: ['#e0503a', 0.15], light: ['#000000', 0], litAbove: 9.5, zenith: '#0a1230', horizonSun: '#a8564a', horizonAway: '#34426e', belt: 0.45, night: 0.25 },
  // night falling, the moon up
  { sun: -8, glow: ['#000000', 0], light: ['#9db4e6', 0.32], litAbove: -10, zenith: '#070c24', horizonSun: '#4c3448', horizonAway: '#1c2850', belt: 0, night: 0.7 },
  // night
  { sun: -12, glow: ['#000000', 0], light: ['#a8bdeb', 0.42], litAbove: -10, zenith: '#050a1e', horizonSun: '#2a2442', horizonAway: '#16203f', belt: 0, night: 1 },
]
const MOON_FROM = 4 // from this key on, the main light is the moon

const color = ([hex, strength]: [string, number]) => new Color(hex).multiplyScalar(strength)
const PREPARED = KEYS.map((key) => ({
  ...key,
  glow: color(key.glow),
  light: color(key.light),
  zenith: new Color(key.zenith),
  horizonSun: new Color(key.horizonSun),
  horizonAway: new Color(key.horizonAway),
}))

// the sun sets in the west-northwest: the range (to the north) is lit from the left
const SUN_HEADING = new Vector3(-0.84, 0, -0.53).normalize()
// the moon rises in the east, over the range as the camera sees it at the last stops
const MOON_RISE = new Vector3(1, 0.105, 0.12).normalize()
export const MOON_DIR = MOON_RISE.clone()
// Its light on the world comes from higher and from the camera's side instead, so the snow faces the camera sees are
// lit; lit from where the disc is, the peaks would be black shapes against it. Films cheat moonlight the same way.
const MOONLIGHT = new Vector3(-0.2, 0.55, 0.8).normalize()

export const SUN_DIR = new Vector3()
export const SUN_COLOR = new Color() // the sun's disc and glow in the sky
export const LIGHT_DIR = new Vector3() // the main light on the mountains and the clouds: the sun, then the moon
export const LIGHT_COLOR = new Color()
export const SKY_ZENITH = new Color()
export const SKY_HORIZON_SUN = new Color()
export const SKY_HORIZON_AWAY = new Color()
// shared uniforms: { value } objects every material holds, so changing .value reaches them all
export const LIT_ABOVE = { value: -10 }
export const BELT = { value: 0 }
export const NIGHT = { value: 0 }
// how far out into space the camera has climbed in the finale, 0 (in the sky) to 1 (the sky black, the clouds and
// mountains gone)
export const SPACE = { value: 0 }
// how far the finale's climb has taken the camera from the mountains, 0 (the last stop) to 1 (about 30 km up, where
// they've melted into the haze), so they never show as a patch of land with an edge
export const CLIMB = { value: 0 }
// how far into a lunar eclipse the moon is, 0 (none) to 1 (fully in the Earth's shadow); set before setEvening()
export const ECLIPSE = { value: 0 }

// Dusk away from the sun: the Belt of Venus, a pink band low in the sky, over the blue-grey shadow of the Earth itself.
export const BELT_PINK = new Color('#e9a6b4')
export const EARTH_SHADOW = new Color('#5f6789')

// the cloud layer: its base and its top (the sea of clouds the peaks stand out of)
export const CLOUD_BASE = 4.8
export const CLOUD_TOP = 7.0

const UP = new Vector3(0, 1, 0)

// how much of the moon the Earth's shadow covers at a point of the eclipse (the sky shader works it out the same way)
export function eclipseCover(eclipse: number) {
  return MathUtils.smoothstep(MathUtils.smoothstep(eclipse, 0, 1), 0.3, 0.95)
}
// the colour moonlight takes in the Earth's shadow: sunlight that came through the Earth's air, reddened
const COPPER = new Color('#c0603c')
const moonlit = new Color()

// turns the moon around the vertical by `degrees`, so it sits at the same place on screen when the camera looks a
// different way (on tall screens it doesn't look to the side of the range)
export function aimMoon(degrees: number) {
  MOON_DIR.copy(MOON_RISE).applyAxisAngle(UP, MathUtils.degToRad(degrees))
}

// at: 0 is the first stop (and the whole rise), 1 the last
export function setEvening(at: number) {
  const x = Math.min(1, Math.max(0, at)) * (KEYS.length - 1)
  const i = Math.min(Math.floor(x), KEYS.length - 2)
  const f = x - i
  const a = PREPARED[i]
  const b = PREPARED[i + 1]
  const mix = (p: number, q: number) => p + (q - p) * f

  const sun = MathUtils.degToRad(mix(a.sun, b.sun))
  SUN_DIR.set(SUN_HEADING.x * Math.cos(sun), Math.sin(sun), SUN_HEADING.z * Math.cos(sun))
  SUN_COLOR.lerpColors(a.glow, b.glow, f)
  LIGHT_COLOR.lerpColors(a.light, b.light, f)
  if (x < MOON_FROM) {
    LIGHT_DIR.copy(SUN_DIR)
    LIT_ABOVE.value = mix(a.litAbove, b.litAbove)
  } else {
    LIGHT_DIR.copy(MOONLIGHT)
    LIT_ABOVE.value = -10
    // in an eclipse the moon's light on the world dims and warms a little
    const cover = eclipseCover(ECLIPSE.value)
    if (cover > 0) {
      const strength = (LIGHT_COLOR.r + LIGHT_COLOR.g + LIGHT_COLOR.b) / 3
      LIGHT_COLOR.lerp(moonlit.copy(COPPER).multiplyScalar(strength), cover * 0.35).multiplyScalar(1 - cover * 0.6)
    }
  }
  SKY_ZENITH.lerpColors(a.zenith, b.zenith, f)
  SKY_HORIZON_SUN.lerpColors(a.horizonSun, b.horizonSun, f)
  SKY_HORIZON_AWAY.lerpColors(a.horizonAway, b.horizonAway, f)
  BELT.value = mix(a.belt, b.belt)
  NIGHT.value = mix(a.night, b.night)
}

setEvening(0)
