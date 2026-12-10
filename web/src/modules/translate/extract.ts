import { mirror, pack } from '../../core/keypoints'
import type { Tracker } from './holistic'

export const MAX_SECONDS = 300

export interface Extracted {
  times: number[] // each frame's time in the video, ms
  frames: Float32Array[] // its 258 numbers
}

// Finds the body and hands in every picture of a video file, on this device. The video plays muted, and at each new
// picture it pauses, the tracker reads that picture, and it plays on: every frame is visited once, with its exact time,
// and nothing is skipped however slow the tracker is. (Seeking frame by frame is slower: each seek decodes forward from
// the last keyframe.) Browsers without per-frame callbacks step through by seeking instead. `onProgress` gets 0 to 1.
export async function extractFromVideo(video: HTMLVideoElement, tracker: Tracker, leftHanded: boolean, onProgress: (share: number) => void, signal: AbortSignal): Promise<Extracted> {
  const out: Extracted = { times: [], frames: [] }
  const add = async (seconds: number) => {
    const frame = pack(await tracker.track(video), video.videoWidth, video.videoHeight)
    out.times.push(seconds * 1000)
    out.frames.push(leftHanded ? mirror(frame) : frame)
    onProgress(Math.min(1, seconds / video.duration))
  }
  video.muted = true
  video.pause()
  await seek(video, 0)
  if ('requestVideoFrameCallback' in video) {
    // the first picture is already showing after the seek, and playing only reports the pictures after it
    await add(video.currentTime)
    await byPlaying(video, add, signal, video.currentTime)
  } else await bySeeking(video, add, signal)
  onProgress(1)
  return out
}

// `after`: the time of the last picture already read, so it isn't read twice.
function byPlaying(video: HTMLVideoElement, add: (seconds: number) => Promise<void>, signal: AbortSignal, after: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let last = after
    let finished = false
    const finish = (error?: unknown) => {
      if (finished) return
      finished = true
      video.pause()
      video.removeEventListener('ended', onEnded)
      if (error) reject(error)
      else resolve()
    }
    const onEnded = () => finish()
    const onFrame = async (_now: number, meta: { mediaTime: number }) => {
      if (finished) return
      if (signal.aborted) return finish(new DOMException('Stopped', 'AbortError'))
      video.pause()
      try {
        if (meta.mediaTime > last) {
          last = meta.mediaTime
          await add(meta.mediaTime)
        }
      } catch (error) {
        return finish(error)
      }
      if (video.ended) return finish()
      video.requestVideoFrameCallback(onFrame)
      video.play().catch(finish)
    }
    video.addEventListener('ended', onEnded)
    video.requestVideoFrameCallback(onFrame)
    video.play().catch(finish)
  })
}

async function bySeeking(video: HTMLVideoElement, add: (seconds: number) => Promise<void>, signal: AbortSignal): Promise<void> {
  const steps = Math.floor(video.duration * 25) // the training videos' 25 frames a second
  for (let i = 0; i < steps; i++) {
    if (signal.aborted) throw new DOMException('Stopped', 'AbortError')
    await seek(video, i / 25)
    await add(i / 25)
  }
}

// Moves the video to `seconds` and waits until that picture is ready. A video already there doesn't fire "seeked", so
// that case resolves at once; a seek that never finishes gives up after 3 s rather than hanging the page.
function seek(video: HTMLVideoElement, seconds: number): Promise<void> {
  if (Math.abs(video.currentTime - seconds) < 0.001 && video.readyState >= 2) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      video.removeEventListener('seeked', done)
      resolve()
    }
    const timer = setTimeout(done, 3000)
    video.addEventListener('seeked', done)
    video.currentTime = seconds
  })
}
