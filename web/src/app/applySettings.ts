import type { Settings } from '../core/settings'

// Writes the settings onto <html>, where the styles pick them up: text size, contrast, motion, the signing hand, the
// cursor, and the page language. main.tsx calls it before the first render, so the first frame already looks right; Layout calls
// it again whenever a setting changes.
export function applySettings(settings: Settings): void {
  const root = document.documentElement
  root.dataset.textSize = settings.textSize
  root.dataset.contrast = settings.contrast
  root.dataset.motion = settings.motion
  root.dataset.hand = settings.handedness
  root.dataset.cursor = settings.cursor
  root.lang = settings.language
}
