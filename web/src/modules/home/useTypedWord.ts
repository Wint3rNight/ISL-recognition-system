import { useEffect, useEffectEvent } from 'react'

export interface TypedWord {
  text: string
  // still typing: the caret shows after it
  typing: boolean
}

const MAX = 16 // letters
const SETTLE_MS = 1200 // after the last key the caret goes
const HOLD_MS = 9000 // after the last key the headline gets its own words back

const LETTER = /^[\p{L}\p{M}'’-]$/u
const FIRST = /^\p{L}$/u

// A hidden thing on the home page: type while the headline is showing and its word becomes what you type ("Say pizza
// to anyone."). Letters, spaces, apostrophes and hyphens; Backspace takes one off, Escape gives the headline its words
// back. Never while a text field or a dialog has the keyboard, and never with Ctrl, Alt or Cmd held, so the browser's
// shortcuts and the page's own keys work as before. A space only counts once a word has started, so before that it
// still scrolls the page.
//
// onChange gets the word as it's typed, and null when the headline should go back to its own words.
export function useTypedWord(showing: () => boolean, onChange: (word: TypedWord | null) => void) {
  const changed = useEffectEvent(onChange)
  const isShowing = useEffectEvent(showing)

  useEffect(() => {
    let text = ''
    let settle = 0
    let hold = 0
    const stop = () => {
      text = ''
      clearTimeout(settle)
      clearTimeout(hold)
      changed(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
      if (editable(e.target) || editable(document.activeElement) || document.querySelector('dialog[open]')) return
      if (!isShowing()) return
      let next: string
      if (e.key === 'Escape') {
        if (text) stop()
        return
      } else if (e.key === 'Backspace') {
        if (!text) return
        next = Array.from(text).slice(0, -1).join('')
      } else if (e.key === ' ') {
        if (!text || text.endsWith(' ')) return
        next = text + ' '
      } else if (LETTER.test(e.key) && (text || FIRST.test(e.key))) {
        next = text + e.key
      } else return
      e.preventDefault()
      if (Array.from(next).length > MAX) return
      if (!next.trim()) return stop()
      text = next
      changed({ text, typing: true })
      clearTimeout(settle)
      clearTimeout(hold)
      settle = window.setTimeout(() => changed({ text: text.trim(), typing: false }), SETTLE_MS)
      hold = window.setTimeout(stop, HOLD_MS)
    }
    addEventListener('keydown', onKey)
    return () => {
      removeEventListener('keydown', onKey)
      clearTimeout(settle)
      clearTimeout(hold)
    }
  }, [])
}

function editable(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select') !== null)
}
