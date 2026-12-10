// MediaPipe's landmarks as the 258 numbers the model reads, and the frames as they go over the wire. Pure TypeScript.
//
// One frame: the 33 body points as (x, y, z, visibility), then the left hand's 21 points as (x, y, z), then the right
// hand's. A part MediaPipe didn't find is zeros. Positions are MediaPipe's (0 to 1 across the image), with y stretched to
// what a 16:9 picture would give (see pack); the model service normalises them the way the training data was.

export const FEATURES = 258
const LEFT_HAND = 132
const RIGHT_HAND = 195

export interface Landmark {
  x: number
  y: number
  z: number
  visibility?: number
}

export interface HolisticLandmarks {
  poseLandmarks?: Landmark[]
  leftHandLandmarks?: Landmark[]
  rightHandLandmarks?: Landmark[]
}

// MediaPipe gives x as a share of the picture's width and y as a share of its height, so the same pose gives other
// numbers on a picture of another shape. The model only saw 1920 x 1080 videos, so y is stretched to what a 16:9
// picture would give: a 4:3 webcam's y counts 4/3 as much, a portrait phone video's about 3.2 times. `width` and
// `height` are the picture's size; without them it is taken as 16:9.
export function pack(result: HolisticLandmarks, width = 16, height = 9): Float32Array {
  const out = new Float32Array(FEATURES)
  const stretch = width > 0 && height > 0 ? (16 / 9) * (height / width) : 1
  result.poseLandmarks?.slice(0, 33).forEach((p, i) => out.set([p.x, p.y * stretch, p.z, p.visibility ?? 0], i * 4))
  result.leftHandLandmarks?.slice(0, 21).forEach((p, i) => out.set([p.x, p.y * stretch, p.z], LEFT_HAND + i * 3))
  result.rightHandLandmarks?.slice(0, 21).forEach((p, i) => out.set([p.x, p.y * stretch, p.z], RIGHT_HAND + i * 3))
  return out
}

export function hasHands(frame: Float32Array): boolean {
  for (let i = LEFT_HAND; i < FEATURES; i++) if (frame[i] !== 0) return true
  return false
}

// For a left-handed signer: the frame as if signed with the other hand. Every x becomes 1 - x and the two hands swap
// places, which after normalisation is exactly the mirroring the model was trained with (ml/training/train.py).
export function mirror(frame: Float32Array): Float32Array {
  const out = new Float32Array(FEATURES)
  for (let i = 0; i < LEFT_HAND; i += 4) out.set([frame[i] === 0 ? 0 : 1 - frame[i], frame[i + 1], frame[i + 2], frame[i + 3]], i)
  const hand = (from: number, to: number) => {
    for (let i = 0; i < 63; i += 3) out.set([frame[from + i] === 0 ? 0 : 1 - frame[from + i], frame[from + i + 1], frame[from + i + 2]], to + i)
  }
  hand(LEFT_HAND, RIGHT_HAND)
  hand(RIGHT_HAND, LEFT_HAND)
  return out
}

// ---- the wire format (model service contract 2): 520 bytes a frame, a float32 time in ms, then 258 float16 ----

export const FRAME_BYTES = 4 + FEATURES * 2

// float32 -> float16 bits, rounding to nearest with ties to even like IEEE 754 and NumPy (the browser's
// DataView.setFloat16 isn't everywhere yet)
const f32 = new Float32Array(1)
const u32 = new Uint32Array(f32.buffer)
function toHalf(value: number): number {
  f32[0] = value
  const x = u32[0]
  const sign = (x >>> 16) & 0x8000
  const exponent = (x >>> 23) & 0xff
  const mantissa = x & 0x7fffff
  if (exponent === 0xff) return sign | 0x7c00 | (mantissa ? 0x200 : 0) // infinity or NaN
  const e = exponent - 127 + 15
  if (e >= 0x1f) return sign | 0x7c00 // too big: infinity
  // keep the top bits, then round on the dropped ones: up if more than half, to even if exactly half
  const roundOff = (kept: number, dropped: number, half: number) => kept + (dropped > half || (dropped === half && kept & 1) ? 1 : 0)
  if (e <= 0) {
    if (e < -10) return sign // too small: zero
    const shift = 14 - e // a subnormal half: the 24-bit significand loses 13 bits, plus one per step below the range
    const full = mantissa | 0x800000
    return sign | roundOff(full >> shift, full & ((1 << shift) - 1), 1 << (shift - 1))
  }
  return sign | roundOff((e << 10) | (mantissa >> 13), mantissa & 0x1fff, 0x1000) // a carry into the exponent is right
}

// Writes one frame at `offset` of a buffer (several frames back to back make an upload's body).
export function writeFrame(view: DataView, offset: number, timeMs: number, frame: Float32Array): void {
  view.setFloat32(offset, timeMs, true)
  for (let i = 0; i < FEATURES; i++) view.setUint16(offset + 4 + i * 2, toHalf(frame[i]), true)
}

export function encodeFrame(timeMs: number, frame: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(FRAME_BYTES)
  writeFrame(new DataView(buffer), 0, timeMs, frame)
  return buffer
}
