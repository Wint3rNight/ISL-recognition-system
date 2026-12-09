import { create } from 'zustand'

import { watchModelStatus, type ModelStatus } from '../core/modelStatus'

// The translator's status, watched once for the whole site: the dot in the top bar and the Translate page read it from
// here, so the model service isn't asked twice.
export const useModelStatus = create<ModelStatus>(() => ({ state: 'checking' }))

let stop: (() => void) | null = null
let users = 0

// Starts the watcher while anything uses it, and stops it when nothing does: call it in an effect and return what it
// returns.
export function startModelStatus(): () => void {
  users += 1
  if (!stop) stop = watchModelStatus((status) => useModelStatus.setState(status, true))
  return () => {
    users -= 1
    if (users === 0 && stop) {
      stop()
      stop = null
    }
  }
}
