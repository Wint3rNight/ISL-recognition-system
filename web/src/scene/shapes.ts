// The shapes the particles take. Each fills two arrays: where every particle sits (in units of half its anchor's
// height, centred on it) and its colour. There are 7,740 particles: 30 frames x 258 numbers, what the model reads in
// one second of signing.

import { GESTURES, handJoints, makeHand, OPEN, type Joints } from './hand'
import { lerp, rgb, seededRandom, type RGB, type Vec3 } from './math'

export const N = 30 * 258

const rand = seededRandom(7)
const ball = (): Vec3 => {
  const u = rand() * 2 - 1
  const a = rand() * 6.283
  const r = Math.cbrt(rand())
  const s = Math.sqrt(1 - u * u)
  return [Math.cos(a) * s * r, Math.sin(a) * s * r, u * r]
}

// Four random numbers per particle, fixed for the page's life: where in a shape it lands, its size, its twinkle.
export const SEED = new Float32Array(N * 4)
for (let i = 0; i < N * 4; i++) SEED[i] = rand()

const COL = {
  translate: rgb('#FF8A65'),
  talk: rgb('#4FD1B5'),
  dictionary: rgb('#5AA9FF'),
  learn: rgb('#8BD46E'),
  play: rgb('#FFC24B'),
  community: rgb('#A68BFF'),
  how: rgb('#FF8FC8'),
  warm: [1, 0.84, 0.74] as RGB,
  gold: [1, 0.86, 0.6] as RGB,
  ice: [0.72, 0.84, 1] as RGB,
}
// in the order of the sections in app/sections.ts; orb:N is section N
const SECTION_COL = [COL.translate, COL.talk, COL.dictionary, COL.learn, COL.play, COL.community, COL.how]

// ---- the hand: each particle belongs to a bone (two joints) or a palm triangle (three), plus a fixed offset ----
const BONES: [number, number, number][] = [
  [0, 1, 0.13], [1, 2, 0.115], [2, 3, 0.1], [3, 4, 0.09], [5, 6, 0.088], [6, 7, 0.08], [7, 8, 0.072],
  [9, 10, 0.09], [10, 11, 0.082], [11, 12, 0.074], [13, 14, 0.087], [14, 15, 0.079], [15, 16, 0.071],
  [17, 18, 0.078], [18, 19, 0.07], [19, 20, 0.064], [5, 9, 0.08], [9, 13, 0.08], [13, 17, 0.075],
]
const TRIS: [number, number, number, number][] = [[0, 5, 9, 0.1], [0, 9, 13, 0.1], [0, 13, 17, 0.095], [1, 2, 5, 0.06]]
const hA = new Uint8Array(N)
const hB = new Uint8Array(N)
const hC = new Uint8Array(N)
const hW = new Float32Array(N * 3)
const hO = new Float32Array(N * 3)
const hTone = new Float32Array(N * 3)
;(function buildHandRecipe() {
  const ref = makeHand({ curl: OPEN })
  const d = (a: number, b: number) => Math.hypot(ref[a][0] - ref[b][0], ref[a][1] - ref[b][1], ref[a][2] - ref[b][2])
  type Part = { kind: 'bone' | 'tri'; a: number; b: number; c: number; r: number; w: number }
  const parts: Part[] = []
  for (const [a, b, r] of BONES) parts.push({ kind: 'bone', a, b, c: b, r, w: d(a, b) * r * 2.2 })
  for (const [a, b, c, r] of TRIS) {
    const s = (d(a, b) + d(b, c) + d(c, a)) / 2
    parts.push({ kind: 'tri', a, b, c, r, w: Math.sqrt(Math.max(0, s * (s - d(a, b)) * (s - d(b, c)) * (s - d(c, a)))) * 1.4 })
  }
  // more particles where the hand is bigger
  const total = parts.reduce((sum, p) => sum + p.w, 0)
  for (let k = 0; k < N; k++) {
    let pick = rand() * total
    let part = parts[0]
    for (const p of parts) {
      pick -= p.w
      if (pick <= 0) {
        part = p
        break
      }
    }
    const o = ball()
    if (part.kind === 'bone') {
      const t = rand()
      hA[k] = part.a
      hB[k] = part.b
      hC[k] = part.b
      hW.set([1 - t, t, 0], k * 3)
      hO.set([o[0] * part.r, o[1] * part.r, o[2] * part.r], k * 3)
    } else {
      let u = rand()
      let v = rand()
      if (u + v > 1) {
        u = 1 - u
        v = 1 - v
      }
      hA[k] = part.a
      hB[k] = part.b
      hC[k] = part.c
      hW.set([1 - u - v, u, v], k * 3)
      hO.set([o[0] * part.r * 0.5, o[1] * part.r * 0.5, o[2] * part.r], k * 3)
    }
    const roll = rand()
    hTone.set(roll < 0.14 ? COL.translate : roll < 0.22 ? COL.ice : COL.warm, k * 3)
  }
})()

// ---- the body: MediaPipe's 33 pose points for a person signing, wrists up, plus two hands ----
const POSE: Vec3[] = [
  [300, 110], [290, 100], [285, 100], [280, 101], [310, 100], [315, 100], [320, 101], [272, 106], [328, 106], [292, 124], [308, 124],
  [240, 180], [360, 180], [200, 260], [400, 260], [230, 190], [372, 190], [222, 198], [380, 198], [226, 186], [376, 186], [232, 190], [370, 190],
  [262, 330], [338, 330], [258, 420], [342, 420], [256, 510], [344, 510], [250, 522], [350, 522], [270, 526], [330, 526],
].map(([x, y]) => [(x - 300) / 215, -(y - 313) / 215, 0] as Vec3)
const POSE_LINKS = [[0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10], [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28], [27, 29], [28, 30], [29, 31], [30, 32], [27, 31], [28, 32]]
const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]]
const SKEL_LINKS = POSE_LINKS.concat(HAND_LINKS.map(([a, b]) => [33 + a, 33 + b]), HAND_LINKS.map(([a, b]) => [54 + a, 54 + b]))
const JOINT_PARTICLES = 75 * 36

// ---- a word, sampled from text drawn on a hidden canvas (again once the real font has loaded) ----
let wordPoints: [number, number][] = []
export const shapeVersion: Record<string, number> = { word: 0 }
function sampleWord(text: string): [number, number][] {
  const c = document.createElement('canvas')
  c.width = 900
  c.height = 300
  const g = c.getContext('2d')
  if (!g) return []
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '600 230px "Anek Latin Variable", system-ui, sans-serif'
  g.fillText(text, 450, 160)
  const data = g.getImageData(0, 0, 900, 300).data
  const pts: [number, number][] = []
  for (let y = 0; y < 300; y += 2) for (let x = 0; x < 900; x += 2) if (data[(y * 900 + x) * 4 + 3] > 128) pts.push([(x - 450) / 150, -(y - 150) / 150])
  return pts
}
export function loadWord(text: string): void {
  wordPoints = sampleWord(text)
  shapeVersion.word++
  document.fonts?.load('600 230px "Anek Latin Variable"').then(() => {
    wordPoints = sampleWord(text)
    shapeVersion.word++
  }).catch(() => {})
}

export interface FillContext {
  t: number
  aspect: number
  arg: string
  hands: Joints[]
  speakLevel: number
  hoverCluster: number
}

export interface Shape {
  gain: number // brightness as glowing dots
  tint: number // how much of the shape's own colour shows as mist
  animated: boolean // refilled every frame
  fill(pos: Float32Array, col: Float32Array, ctx: FillContext): void
}

export const SHAPES: Record<string, Shape> = {
  hand: {
    gain: 0.95,
    tint: 0.12,
    animated: true,
    fill(pos, col, ctx) {
      const hands = ctx.hands
      for (let k = 0; k < N; k++) {
        const J = hands[hands.length === 2 ? k & 1 : 0]
        const a = J[hA[k]]
        const b = J[hB[k]]
        const c = J[hC[k]]
        const w = k * 3
        pos[w] = a[0] * hW[w] + b[0] * hW[w + 1] + c[0] * hW[w + 2] + hO[w]
        pos[w + 1] = a[1] * hW[w] + b[1] * hW[w + 1] + c[1] * hW[w + 2] + hO[w + 1]
        pos[w + 2] = a[2] * hW[w] + b[2] * hW[w + 1] + c[2] * hW[w + 2] + hO[w + 2]
        col[w] = hTone[w]
        col[w + 1] = hTone[w + 1]
        col[w + 2] = hTone[w + 2]
      }
    },
  },
  skeleton: {
    gain: 1.4,
    tint: 1,
    animated: true,
    fill(pos, col, ctx) {
      const t = ctx.t
      const J: Vec3[] = POSE.map((p, i) => (i >= 13 && i <= 22 ? [p[0] + Math.sin(t * 1.6 + (i % 2) * 2) * 0.03, p[1] + Math.cos(t * 1.9 + (i % 2)) * 0.03, 0] : p))
      const hand = (wrist: Vec3, flip: number, phase: number) =>
        handJoints(GESTURES.openClose(t + phase), flip).map(([x, y, z]) => [wrist[0] + x * 0.12, wrist[1] + (y + 0.95) * 0.12 + 0.02, z * 0.12] as Vec3)
      J.push(...hand(J[15], -1, 0), ...hand(J[16], 1, 1.3))
      for (let k = 0; k < N; k++) {
        const w = k * 3
        if (k < JOINT_PARTICLES) {
          const j = k % 75
          const p = J[j]
          const base = j < 33 ? COL.ice : COL.translate
          const r = j < 33 ? 0.034 : 0.014
          const s = k * 4
          pos[w] = p[0] + (SEED[s] - 0.5) * r
          pos[w + 1] = p[1] + (SEED[s + 1] - 0.5) * r
          pos[w + 2] = p[2] + (SEED[s + 2] - 0.5) * r
          col[w] = base[0]
          col[w + 1] = base[1]
          col[w + 2] = base[2]
        } else {
          const [a, b] = SKEL_LINKS[(k - JOINT_PARTICLES) % SKEL_LINKS.length]
          const u = SEED[k * 4]
          const base = a < 33 ? COL.ice : COL.translate
          pos[w] = lerp(J[a][0], J[b][0], u)
          pos[w + 1] = lerp(J[a][1], J[b][1], u)
          pos[w + 2] = lerp(J[a][2], J[b][2], u)
          col[w] = base[0] * 0.35
          col[w + 1] = base[1] * 0.35
          col[w + 2] = base[2] * 0.35
        }
      }
    },
  },
  grid: {
    gain: 1.9,
    tint: 1,
    animated: false,
    fill(pos, col, ctx) {
      const gw = Math.min(ctx.aspect * 0.96, 3.4)
      const gh = 0.86
      for (let k = 0; k < N; k++) {
        const r = Math.floor(k / 258)
        const c = k % 258
        const w = k * 3
        const v = 0.5 + 0.5 * Math.sin(c * 0.37 + r * 0.21 + Math.sin(c * 0.05) * 3)
        const base = c < 132 ? COL.dictionary : COL.translate // the body's numbers, then the hands'
        const b = 0.18 + v * 0.95
        pos[w] = ((c / 257) * 2 - 1) * gw
        pos[w + 1] = (1 - (r / 29) * 2) * gh
        pos[w + 2] = 0
        col[w] = base[0] * b
        col[w + 1] = base[1] * b
        col[w + 2] = base[2] * b
      }
    },
  },
  word: {
    gain: 1.0,
    tint: 1,
    animated: false,
    fill(pos, col, ctx) {
      const fit = Math.min(1, (ctx.aspect * 0.95) / 3)
      for (let k = 0; k < N; k++) {
        const p = wordPoints.length ? wordPoints[Math.floor(SEED[k * 4] * wordPoints.length)] : [0, 0]
        const w = k * 3
        const s = k * 4
        pos[w] = (p[0] + (SEED[s + 1] - 0.5) * 0.012) * fit
        pos[w + 1] = (p[1] + (SEED[s + 2] - 0.5) * 0.012) * fit
        pos[w + 2] = (SEED[s + 3] - 0.5) * 0.08
        const b = 0.75 + SEED[s + 1] * 0.4
        col[w] = COL.gold[0] * b
        col[w + 1] = COL.gold[1] * b
        col[w + 2] = COL.gold[2] * b
      }
    },
  },
  wave: {
    gain: 1.0,
    tint: 1,
    animated: true,
    fill(pos, col, ctx) {
      const t = ctx.t
      const ww = Math.min(ctx.aspect * 0.95, 2.8)
      const amp = 0.3 + ctx.speakLevel * 0.5
      for (let k = 0; k < N; k++) {
        const w = k * 3
        const s = k * 4
        const u = (k / N) * 2 - 1
        const e = Math.exp(-u * u * 2.2)
        const y = e * amp * (0.55 * Math.sin(u * 9 - t * 5) + 0.3 * Math.sin(u * 17 + t * 3.7) + 0.15 * Math.sin(u * 31 - t * 8))
        pos[w] = u * ww
        pos[w + 1] = y + (SEED[s] - 0.5) * (0.05 + e * 0.22) * (0.6 + ctx.speakLevel)
        pos[w + 2] = Math.sin(u * 4 + t) * 0.15
        const m = (u + 1) / 2
        col[w] = lerp(COL.translate[0], COL.play[0], m)
        col[w + 1] = lerp(COL.translate[1], COL.play[1], m)
        col[w + 2] = lerp(COL.translate[2], COL.play[2], m)
      }
    },
  },
  menu: {
    gain: 1.1,
    tint: 0.75,
    animated: true,
    fill(pos, col, ctx) {
      const t = ctx.t
      const spacing = Math.min((ctx.aspect * 2) / 4, 1.6)
      for (let k = 0; k < N; k++) {
        const i = k & 3
        const w = k * 3
        const s = k * 4
        const cx = (i - 1.5) * spacing
        const hovered = i === ctx.hoverCluster
        const r = (hovered ? 0.62 : 0.42) * Math.cbrt(SEED[s + 3])
        const th = SEED[s] * 6.283 + t * (hovered ? 1.2 : 0.35)
        const ph = Math.acos(SEED[s + 1] * 2 - 1)
        pos[w] = cx + Math.cos(th) * Math.sin(ph) * r
        pos[w + 1] = Math.cos(ph) * r * 0.9
        pos[w + 2] = Math.sin(th) * Math.sin(ph) * r
        const c = SECTION_COL[i]
        const b = hovered ? 1.25 : 0.9
        col[w] = c[0] * b
        col[w + 1] = c[1] * b
        col[w + 2] = c[2] * b
      }
    },
  },
  orb: {
    gain: 1.0,
    tint: 0.6,
    animated: true,
    fill(pos, col, ctx) {
      const t = ctx.t
      const c = SECTION_COL[Number(ctx.arg)] ?? COL.warm
      for (let k = 0; k < N; k++) {
        const w = k * 3
        const s = k * 4
        const r = 0.75 * Math.cbrt(SEED[s + 3])
        const th = SEED[s] * 6.283 + t * 0.3
        const ph = Math.acos(SEED[s + 1] * 2 - 1)
        pos[w] = Math.cos(th) * Math.sin(ph) * r
        pos[w + 1] = Math.cos(ph) * r
        pos[w + 2] = Math.sin(th) * Math.sin(ph) * r
        const b = 0.6 + SEED[s + 2] * 0.6
        col[w] = c[0] * b
        col[w + 1] = c[1] * b
        col[w + 2] = c[2] * b
      }
    },
  },
  // falling through cloud: particles spread over the whole view, streaming up (going down) or down (going up)
  field: {
    gain: 0.6,
    tint: 0,
    animated: true,
    fill(pos, col, ctx) {
      const dir = ctx.arg === 'up' ? -1 : 1
      const wide = ctx.aspect * 1.15
      const t = ctx.t
      for (let k = 0; k < N; k++) {
        const w = k * 3
        const s = k * 4
        const y = ((((SEED[s + 1] + t * 0.12 * dir * (0.5 + SEED[s + 3])) % 1) + 1) % 1)
        pos[w] = (SEED[s] * 2 - 1) * wide
        pos[w + 1] = y * 2.4 - 1.2
        pos[w + 2] = (SEED[s + 2] - 0.5) * 2
        const m = SEED[s + 2]
        col[w] = lerp(COL.ice[0], COL.warm[0], m)
        col[w + 1] = lerp(COL.ice[1], COL.warm[1], m)
        col[w + 2] = lerp(COL.ice[2], COL.warm[2], m)
      }
    },
  },
}

export type ShapeKey =
  | 'hand:hero'
  | 'hand:script'
  | 'hand:hello'
  | 'hand:live'
  | 'hand:rest'
  | 'skeleton'
  | 'grid'
  | 'word'
  | 'wave'
  | 'menu'
  | 'orb:0'
  | 'orb:1'
  | 'orb:2'
  | 'orb:3'
  | 'orb:4'
  | 'orb:5'
  | 'orb:6'
  | 'field:up'
  | 'field:down'
