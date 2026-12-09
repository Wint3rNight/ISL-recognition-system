// Sends a whole recording's frames to the model service in one request and gets back what the live stream would have
// answered for each window. The caption engine then turns those answers into words, the same way it does live.

import type { StreamResult } from './captions'
import { FRAME_BYTES, writeFrame } from './keypoints'

export interface Transcript {
  results: StreamResult[]
  frames: number
  duration_ms: number
}

export class TranscribeError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'TranscribeError'
    this.status = status
  }
}

export async function transcribe(modelUrl: string, times: number[], frames: Float32Array[], signal?: AbortSignal): Promise<Transcript> {
  const body = new ArrayBuffer(frames.length * FRAME_BYTES)
  const view = new DataView(body)
  frames.forEach((frame, i) => writeFrame(view, i * FRAME_BYTES, times[i], frame))
  let response: Response
  try {
    response = await fetch(`${modelUrl}/v1/transcribe`, { method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' }, signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new TranscribeError(0, "Couldn't reach the translator.")
  }
  if (!response.ok) {
    const detail = await response.json().then((b) => b?.detail).catch(() => null)
    throw new TranscribeError(response.status, typeof detail === 'string' ? detail : `HTTP ${response.status}`)
  }
  return response.json() as Promise<Transcript>
}
