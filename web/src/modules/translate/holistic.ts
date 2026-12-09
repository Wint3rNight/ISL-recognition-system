// Google's older JavaScript MediaPipe Holistic, the hand and body tracker whose numbers match the model's training
// data (measured in tools/parity: the newer tasks-vision tracker costs 15 to 25 points of accuracy). Its files are
// served by the site from /mediapipe/holistic/ (web/scripts/copy-mediapipe.mjs) and loaded only when the camera starts.

import type { HolisticLandmarks } from '../../core/keypoints'

const BASE = '/mediapipe/holistic/'

interface HolisticInstance {
  setOptions(options: Record<string, unknown>): void
  onResults(listener: (results: HolisticLandmarks) => void): void
  initialize(): Promise<void>
  send(inputs: { image: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement }): Promise<void>
  close(): Promise<void>
}

declare global {
  interface Window {
    Holistic?: new (config: { locateFile: (file: string) => string }) => HolisticInstance
  }
}

let script: Promise<void> | null = null

function loadScript(): Promise<void> {
  script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = `${BASE}holistic.js`
    tag.async = true
    tag.onload = () => resolve()
    tag.onerror = () => {
      script = null
      reject(new Error("Couldn't load the hand tracker"))
    }
    document.head.append(tag)
  })
  return script
}

export interface Tracker {
  // Landmarks for the image as it is now; resolves once MediaPipe has looked at it.
  track(image: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement): Promise<HolisticLandmarks>
  close(): Promise<void>
}

// The training's settings (ml/data_collection/prepare_include50.py): model complexity 1, smoothing on, detection and
// tracking confidence 0.5. Face refinement and segmentation are off: the model doesn't use them.
export async function createTracker(): Promise<Tracker> {
  await loadScript()
  if (!window.Holistic) throw new Error("The hand tracker didn't start")
  const holistic = new window.Holistic({ locateFile: (file) => `${BASE}${file}` })
  holistic.setOptions({ modelComplexity: 1, smoothLandmarks: true, enableSegmentation: false, refineFaceLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 })
  let latest: HolisticLandmarks = {}
  holistic.onResults((results) => {
    latest = results
  })
  await holistic.initialize()
  return {
    async track(image) {
      latest = {}
      await holistic.send({ image })
      return latest
    },
    close: () => holistic.close(),
  }
}
