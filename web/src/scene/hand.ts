// A hand in 3D, in hand units (1 unit is about wrist to middle knuckle), with the palm facing the viewer. Its 21 points
// are in MediaPipe's order, so a hand from the camera can take its place.

import { clamp, smooth, type Vec3 } from './math'

export type Joints = Vec3[] // 21 points

interface Pose {
  at: Vec3
  curl: number[] // thumb, index, middle, ring, little: 0 straight, 1 fully bent
  spread?: number
  roll?: number
  pitch?: number
  yaw?: number
}

const FINGERS = [
  { a: -0.78, base: 0.36, bones: [0.29, 0.24, 0.2] },
  { a: -0.28, base: 0.93, bones: [0.4, 0.24, 0.19] },
  { a: -0.07, base: 0.97, bones: [0.44, 0.27, 0.2] },
  { a: 0.14, base: 0.93, bones: [0.41, 0.25, 0.19] },
  { a: 0.35, base: 0.85, bones: [0.33, 0.19, 0.17] },
]

export function makeHand(pose: Pick<Pose, 'curl' | 'spread' | 'roll' | 'pitch' | 'yaw'>): Joints {
  const { curl, spread = 1, roll = 0, pitch = 0, yaw = 0 } = pose
  const local: Vec3[] = new Array(21)
  local[0] = [0, 0, 0]
  FINGERS.forEach((f, i) => {
    const ang = f.a * spread
    const dx = Math.sin(ang)
    const dy = Math.cos(ang)
    const first = i === 0 ? 1 : i * 4 + 1
    let x = dx * f.base
    let y = dy * f.base
    let z = i === 0 ? 0.08 : 0
    let flex = 0
    local[first] = [x, y, z]
    for (let j = 0; j < 3; j++) {
      const len = f.bones[j]
      if (i === 0) {
        // the thumb bends sideways and toward the viewer
        const c = curl[0]
        const a2 = ang + c * (0.5 + j * 0.5)
        const fz = 0.35 + c * 0.35
        const n = Math.hypot(1, fz)
        x += (Math.sin(a2) * len) / n
        y += (Math.cos(a2) * len) / n
        z += (fz * len) / n
      } else {
        flex += curl[i] * [1.3, 1.5, 1.1][j]
        x += dx * Math.cos(flex) * len
        y += dy * Math.cos(flex) * len
        z += Math.sin(flex) * len
      }
      local[first + 1 + j] = [x, y, z]
    }
  })
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const cr = Math.cos(roll)
  const sr = Math.sin(roll)
  return local.map(([x, y, z]) => {
    const x1 = x * cy + z * sy
    const z1 = -x * sy + z * cy
    const y2 = y * cp - z1 * sp
    const z2 = y * sp + z1 * cp
    return [x1 * cr - y2 * sr, x1 * sr + y2 * cr, z2] as Vec3
  })
}

export const OPEN = [0, 0, 0, 0, 0]
const FIST = [0.75, 1, 1, 1, 1]

// Made-up signing motions, as poses over time, for when no real signer's keypoints are available.
export const GESTURES = {
  rest: (t: number): Pose => ({ at: [0.05, -0.95 + Math.sin(t * 1.3) * 0.02, 0], curl: [0.2, 0.15, 0.2, 0.25, 0.3], spread: 0.9, roll: 0.06, pitch: -0.08, yaw: 0.25 }),
  wave: (t: number): Pose => ({ at: [0.1, -0.95, 0], curl: OPEN, spread: 1.08, roll: Math.sin(t * 3.4) * 0.34 - 0.04, pitch: -0.06, yaw: 0.12 }),
  thanks: (t: number): Pose => {
    const k = smooth(clamp(((t % 3.2) - 0.4) / 1.8, 0, 1))
    return { at: [-0.1 + k * 0.25, -0.75 - k * 0.35, k * 0.8], curl: [0.12, 0, 0, 0, 0], spread: 0.35, roll: 0.1 - k * 0.15, pitch: k * 0.5, yaw: -0.45 }
  },
  yes: (t: number): Pose => ({ at: [0.05, -0.75, 0], curl: FIST, spread: 0.6, roll: 0.05, pitch: Math.max(0, Math.sin(t * 5.5)) * 0.6 - 0.15, yaw: 0.45 }),
  please: (t: number): Pose => ({ at: [Math.cos(t * 3) * 0.18, -0.8 + Math.sin(t * 3) * 0.14, 0.2], curl: [0.1, 0, 0, 0, 0], spread: 0.35, roll: 0.1, pitch: 0.45, yaw: -0.4 }),
  openClose: (t: number): Pose => {
    const k = 0.3 - 0.3 * Math.cos(t * 2.6)
    return { at: [0, -0.95, 0], curl: [k * 0.8, k, k, k, k], spread: 1 - k * 0.3, roll: -0.05, pitch: 0, yaw: 0.15 }
  },
  hello: (t: number): Pose => {
    const k = smooth(clamp(((t % 2.6) / 2.6) * 1.6, 0, 1))
    return { at: [-0.2 + k * 0.32, -0.9 + k * 0.08, 0], curl: OPEN, spread: 0.5, roll: 0.3 - k * 0.62, pitch: -0.05, yaw: 0.2 }
  },
} satisfies Record<string, (t: number) => Pose>

export type GestureName = keyof typeof GESTURES

// The pose's 21 points placed in the scene; flip = -1 mirrors it (a left hand).
export function handJoints(pose: Pose, flip = 1): Joints {
  return makeHand(pose).map(([x, y, z]) => [(pose.at[0] + x) * 0.95 * flip, (pose.at[1] + y) * 0.95, (pose.at[2] + z) * 0.95] as Vec3)
}
