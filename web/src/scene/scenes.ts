// The light of each place: sky colours, the soft glow, how much cloud, fog and dust, and whether the particles are mist
// (light skies) or glowing dots (dark ones).

import { lerp, rgb, type RGB, type Vec3 } from './math'

export interface Scene {
  top: RGB
  horizon: RGB
  lit: RGB
  shade: RGB
  glow: RGB
  glowAt: Vec3 // x share of the width, y share of the height from the bottom, strength
  cloud: number
  fog: number
  dust: number
  mist: number // 1: particles are puffs of mist; 0: glowing dots
  dark: number // 1: light text on a dark sky
}

interface RawScene {
  top: string
  horizon: string
  lit: string
  shade: string
  glow: string
  glowAt: Vec3
  cloud: number
  fog: number
  dust: number
  mist: number
  dark: number
}

const RAW = {
  hero: { top: '#9AA9DA', horizon: '#F6C4A2', lit: '#FFF3E8', shade: '#C59DB0', glow: '#FFD2A6', glowAt: [0.5, 0.12, 1], cloud: 1, fog: 0, dust: 0, mist: 1, dark: 0 },
  fog: { top: '#E4E2EE', horizon: '#F3EDEE', lit: '#FFFFFF', shade: '#CFCADB', glow: '#FFFFFF', glowAt: [0.5, 0.5, 0.4], cloud: 1, fog: 1, dust: 0, mist: 1, dark: 0 },
  points: { top: '#04061A', horizon: '#121838', lit: '#AEB8E2', shade: '#2A305E', glow: '#4F5FE8', glowAt: [0.72, 0.4, 0.6], cloud: 0.16, fog: 0, dust: 0.6, mist: 0, dark: 1 },
  grid: { top: '#030A20', horizon: '#0A2752', lit: '#9CC2FF', shade: '#1B3463', glow: '#3E8BFF', glowAt: [0.5, 0.05, 0.8], cloud: 0.12, fog: 0, dust: 0.4, mist: 0, dark: 1 },
  word: { top: '#120A12', horizon: '#6A381A', lit: '#FFD9A0', shade: '#5A3420', glow: '#FFB45A', glowAt: [0.66, 0.25, 1], cloud: 0.2, fog: 0, dust: 0.3, mist: 0, dark: 1 },
  wave: { top: '#2B2864', horizon: '#E0877F', lit: '#F6CFC6', shade: '#7A5C8A', glow: '#FFAE85', glowAt: [0.7, 0.1, 1], cloud: 0.55, fog: 0, dust: 0.1, mist: 0, dark: 1 },
  rise: { top: '#EEF2FA', horizon: '#FBF6EF', lit: '#FFFFFF', shade: '#C9D3E6', glow: '#FFFFFF', glowAt: [0.5, 0.6, 0.4], cloud: 1, fog: 1, dust: 0, mist: 1, dark: 0 },
  surface: { top: '#5F9BDB', horizon: '#CFE4F6', lit: '#FFFFFF', shade: '#97B0CF', glow: '#FFF4D6', glowAt: [0.82, 0.88, 1], cloud: 1, fog: 0, dust: 0, mist: 1, dark: 0 },
  talk: { top: '#86B8C2', horizon: '#EEE2C8', lit: '#FFFDF6', shade: '#A9C2BF', glow: '#FFF1D2', glowAt: [0.2, 0.75, 0.9], cloud: 0.9, fog: 0, dust: 0, mist: 1, dark: 0 },
  learn: { top: '#8CB9A0', horizon: '#E8EDC6', lit: '#FFFFF4', shade: '#AFC3A6', glow: '#FFF6C8', glowAt: [0.75, 0.85, 1], cloud: 1, fog: 0, dust: 0, mist: 1, dark: 0 },
  play: { top: '#7FA9D3', horizon: '#F2CF8E', lit: '#FFF8EC', shade: '#CDBBA6', glow: '#FFE2A0', glowAt: [0.9, 0.6, 1], cloud: 1, fog: 0, dust: 0, mist: 1, dark: 0 },
  community: { top: '#8E89C8', horizon: '#E8B4C2', lit: '#FBEFF5', shade: '#A48DBB', glow: '#FFD0DA', glowAt: [0.85, 0.3, 1], cloud: 1, fog: 0, dust: 0, mist: 1, dark: 0 },
  how: { top: '#9A9CC8', horizon: '#F0D2D8', lit: '#FFF4F6', shade: '#B39DBD', glow: '#FFD6E4', glowAt: [0.3, 0.2, 1], cloud: 0.8, fog: 0, dust: 0.15, mist: 1, dark: 0 },
  settings: { top: '#C9D0EA', horizon: '#F3EDE9', lit: '#FFFFFF', shade: '#B9C0D8', glow: '#FFF4E6', glowAt: [0.8, 0.7, 0.6], cloud: 0.7, fog: 0, dust: 0, mist: 1, dark: 0 },
} satisfies Record<string, RawScene>

export type SceneName = keyof typeof RAW | 'translate' | 'dictionary'

function parse(s: RawScene): Scene {
  return { ...s, top: rgb(s.top), horizon: rgb(s.horizon), lit: rgb(s.lit), shade: rgb(s.shade), glow: rgb(s.glow), glowAt: [...s.glowAt] }
}

const parsed = Object.fromEntries(Object.entries(RAW).map(([name, s]) => [name, parse(s)])) as Record<keyof typeof RAW, Scene>

// Translate is the dawn of the front page; the Dictionary is the clear morning above the clouds.
export const SCENES: Record<SceneName, Scene> = { ...parsed, translate: parsed.hero, dictionary: parsed.surface }

const mix3 = <T extends number[]>(a: T, b: T, t: number) => a.map((v, i) => lerp(v, b[i], t)) as T

export function mixScene(a: Scene, b: Scene, t: number): Scene {
  return {
    top: mix3(a.top, b.top, t),
    horizon: mix3(a.horizon, b.horizon, t),
    lit: mix3(a.lit, b.lit, t),
    shade: mix3(a.shade, b.shade, t),
    glow: mix3(a.glow, b.glow, t),
    glowAt: mix3(a.glowAt, b.glowAt, t),
    cloud: lerp(a.cloud, b.cloud, t),
    fog: lerp(a.fog, b.fog, t),
    dust: lerp(a.dust, b.dust, t),
    mist: lerp(a.mist, b.mist, t),
    dark: lerp(a.dark, b.dark, t),
  }
}
