// The live connection to the model service: frames go out (520 bytes each, see keypoints.ts), answers come back as
// JSON five times a second. If the connection drops it tries again, waiting a little longer each time (1, 2, 4, up to
// 10 s). Frames sent while it's down are dropped, not queued: an old frame is worth nothing to a live caption.

import type { StreamResult } from './captions'
import { encodeFrame } from './keypoints'

export type StreamState = 'connecting' | 'open' | 'retrying' | 'refused'

export interface ModelStream {
  send(timeMs: number, frame: Float32Array): void
  close(): void
}

// http://host:8001 -> ws://host:8001/v1/stream (https -> wss)
export function streamUrl(modelUrl: string): string {
  return `${modelUrl.replace(/^http/, 'ws')}/v1/stream`
}

const MAX_BUFFERED = 64 * 1024 // if this much is waiting to go out, the network is behind: skip frames

export function openModelStream(url: string, onResult: (result: StreamResult) => void, onState: (state: StreamState, reason?: string) => void): ModelStream {
  let socket: WebSocket | null = null
  let closed = false
  let delay = 1000
  let timer: ReturnType<typeof setTimeout> | undefined

  function connect() {
    onState('connecting')
    const s = new WebSocket(url)
    s.binaryType = 'arraybuffer'
    socket = s
    s.onopen = () => {
      delay = 1000
      onState('open')
    }
    s.onmessage = (event) => {
      if (typeof event.data === 'string') onResult(JSON.parse(event.data) as StreamResult)
    }
    s.onclose = (event) => {
      socket = null
      if (closed) return
      // 4400 and 4403 mean the service refuses what we send (a version or origin mismatch): trying again won't help
      if (event.code === 4400 || event.code === 4403) {
        onState('refused', event.reason)
        return
      }
      onState('retrying')
      timer = setTimeout(connect, delay)
      delay = Math.min(delay * 2, 10_000)
    }
  }
  connect()

  return {
    send(timeMs, frame) {
      if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < MAX_BUFFERED) socket.send(encodeFrame(timeMs, frame))
    },
    close() {
      closed = true
      clearTimeout(timer)
      socket?.close()
    },
  }
}
