// Keeps an eye on the model service, so the site can say whether the translator works right now.
//   ready: the real model is loaded
//   stub: the service runs its stand-in, which makes up answers (demo mode)
//   unavailable: the service can't be reached, took longer than 3 s to answer, or has no model loaded
//   checking: no answer yet
// It asks every 30 s, and every 5 s while the translator is unavailable so it notices quickly when it's back. While the
// tab is hidden it doesn't ask at all; coming back to the tab, or the device coming back online, asks at once. Those
// two only apply where there's a page to watch, so this file also runs outside a browser.

import { MODEL_URL } from './config'

export type ModelState = 'ready' | 'stub' | 'unavailable' | 'checking'

export interface ModelStatus {
  state: ModelState
  version?: string
}

const EVERY_MS = 30_000
const WHILE_DOWN_MS = 5_000
const TIMEOUT_MS = 3_000

const page = typeof document !== 'undefined' ? document : null
const hidden = () => page?.hidden ?? false

async function check(): Promise<ModelStatus> {
  try {
    const response = await fetch(`${MODEL_URL}/v1/health`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!response.ok) return { state: 'unavailable' }
    const health = (await response.json()) as { recognizer?: string; model_loaded?: boolean; version?: string | null }
    if (!health.model_loaded) return { state: 'unavailable' }
    return { state: health.recognizer === 'stub' ? 'stub' : 'ready', version: health.version ?? undefined }
  } catch {
    return { state: 'unavailable' }
  }
}

// Calls `onChange` with "checking" at once, then whenever the status changes. Returns a function that stops watching.
export function watchModelStatus(onChange: (status: ModelStatus) => void): () => void {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let asking = false
  let last = ''

  async function ask() {
    clearTimeout(timer)
    if (stopped || asking || hidden()) return
    asking = true
    const status = await check()
    asking = false
    if (stopped) return
    const key = `${status.state} ${status.version ?? ''}`
    if (key !== last) {
      last = key
      onChange(status)
    }
    if (!hidden()) timer = setTimeout(ask, status.state === 'unavailable' ? WHILE_DOWN_MS : EVERY_MS)
  }

  const askNow = () => void ask()
  page?.addEventListener('visibilitychange', askNow)
  page?.defaultView?.addEventListener('online', askNow)
  onChange({ state: 'checking' })
  askNow()

  return () => {
    stopped = true
    clearTimeout(timer)
    page?.removeEventListener('visibilitychange', askNow)
    page?.defaultView?.removeEventListener('online', askNow)
  }
}
