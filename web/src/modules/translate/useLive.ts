import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { useSettings } from '../../app/settingsStore'
import { CaptionEngine, type StreamResult, type Word } from '../../core/captions'
import { MODEL_URL } from '../../core/config'
import { hasHands, mirror, pack, type HolisticLandmarks } from '../../core/keypoints'
import { openModelStream, streamUrl, type StreamState } from '../../core/modelStream'
import { createTracker } from './holistic'

export type CameraState = 'idle' | 'asking' | 'loading' | 'live' | 'denied' | 'missing' | 'failed'

// The 21 points of a hand, joined into fingers, for drawing it over the camera picture.
const FINGERS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]]

function draw(canvas: HTMLCanvasElement | null, video: HTMLVideoElement, result: HolisticLandmarks) {
  if (!canvas) return
  const { clientWidth: w, clientHeight: h } = video
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, w, h)
  // the picture is shown with object-fit: cover, so points are placed the same way
  const scale = Math.max(w / video.videoWidth, h / video.videoHeight)
  const dx = (w - video.videoWidth * scale) / 2
  const dy = (h - video.videoHeight * scale) / 2
  const at = (p: { x: number; y: number }) => [dx + p.x * video.videoWidth * scale, dy + p.y * video.videoHeight * scale] as const
  for (const [hand, colour] of [[result.leftHandLandmarks, '#ffd9a0'], [result.rightHandLandmarks, '#9fd3ff']] as const) {
    if (!hand?.length) continue
    ctx.strokeStyle = colour
    ctx.fillStyle = colour
    ctx.lineWidth = 3
    for (const finger of FINGERS) {
      ctx.beginPath()
      finger.forEach((i, k) => (k ? ctx.lineTo(...at(hand[i])) : ctx.moveTo(...at(hand[i]))))
      ctx.stroke()
    }
    for (const p of hand) {
      ctx.beginPath()
      ctx.arc(...at(p), 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

// Puts the camera's picture on the page's <video>, or takes it off (null).
async function show(element: HTMLVideoElement, media: MediaStream | null): Promise<void> {
  element.srcObject = media
  if (media) await element.play().catch(() => undefined)
}

// Waits for the camera's next picture (or the next screen refresh where that isn't available). Neither fires while
// the tab is hidden, so tracking pauses by itself.
function nextFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => {
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(() => resolve())
    else requestAnimationFrame(() => resolve())
  })
}

// The live translator: camera -> MediaPipe (on this device) -> 258 numbers a frame -> the model service -> the caption
// engine -> words. Only the numbers leave the device.
export function useLive(video: RefObject<HTMLVideoElement | null>, overlay: RefObject<HTMLCanvasElement | null>, onWord: (word: Word) => void) {
  const [camera, setCamera] = useState<CameraState>('idle')
  const [stream, setStream] = useState<StreamState | 'off'>('off')
  const [refusal, setRefusal] = useState<string | undefined>()
  const [latest, setLatest] = useState<StreamResult | null>(null)
  const [handsSeen, setHandsSeen] = useState(false)
  const handedness = useSettings((s) => s.handedness)
  const leftHanded = useRef(handedness === 'left')
  useEffect(() => {
    leftHanded.current = handedness === 'left'
  }, [handedness])
  const stopRef = useRef<(() => void) | null>(null)

  const stop = useCallback(() => {
    stopRef.current?.()
    stopRef.current = null
    setCamera('idle')
    setStream('off')
    setLatest(null)
    setHandsSeen(false)
  }, [])

  const start = useCallback(async () => {
    const element = video.current
    if (!element || stopRef.current) return
    setCamera('asking')
    let media: MediaStream
    try {
      media = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false })
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      setCamera(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'failed')
      return
    }
    await show(element, media)
    setCamera('loading')
    let tracker: Awaited<ReturnType<typeof createTracker>>
    try {
      tracker = await createTracker()
    } catch {
      media.getTracks().forEach((t) => t.stop())
      setCamera('failed')
      return
    }

    const engine = new CaptionEngine()
    const connection = openModelStream(
      streamUrl(MODEL_URL),
      (result) => {
        setLatest(result)
        const word = engine.push(result)
        if (word) onWord(word)
      },
      (state, reason) => {
        setStream(state)
        setRefusal(reason)
      },
    )
    let running = true
    stopRef.current = () => {
      running = false
      connection.close()
      void tracker.close()
      media.getTracks().forEach((t) => t.stop())
      void show(element, null)
      overlay.current?.getContext('2d')?.clearRect(0, 0, overlay.current.width, overlay.current.height)
    }
    setCamera('live')

    const startedAt = performance.now()
    while (running) {
      await nextFrame(element)
      if (!running) break
      if (element.readyState < 2) continue
      const time = performance.now() - startedAt
      const result = await tracker.track(element)
      if (!running) break
      const frame = leftHanded.current ? mirror(pack(result)) : pack(result)
      connection.send(time, frame)
      setHandsSeen(hasHands(frame))
      draw(overlay.current, element, result)
    }
  }, [video, overlay, onWord])

  useEffect(() => stop, [stop])

  return { camera, stream, refusal, latest, handsSeen, start, stop }
}
