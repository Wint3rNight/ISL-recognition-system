import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { useReducedMotion } from './useReducedMotion'
import { useSettings } from './settingsStore'

// The round cursor, for mouse users: a small dot right where the pointer is, and a thin ring that trails it a little.
// Over something you can click the ring grows; pressing shrinks it. Both invert whatever is behind them, so they show
// on the bright sky, the night and the white cards alike. It turns on when a mouse actually moves (not from a guess
// about the device, which laptops with touch screens get wrong) and steps aside as soon as a finger or a pen is used.
// Text fields keep the text cursor, and it's off with high contrast or when Settings says "Standard". While it's on,
// <html> carries data-cursor-on and the styles hide the normal arrow.
//
// The world behind the home page can ask for the "play" look (the ring brightens over something hidden you can play
// with) by setting data-cursor-play on <html>.

const CLICKABLE = 'a[href], button, [role="button"], label, summary, select, input[type="radio"], input[type="checkbox"], input[type="range"]'
const TEXT = 'input:not([type="radio"], [type="checkbox"], [type="range"], [type="button"], [type="submit"], [type="file"], [type="color"]), textarea, [contenteditable="true"], [data-cursor="text"]'

export function Cursor() {
  const cursor = useSettings((s) => s.cursor)
  const contrast = useSettings((s) => s.contrast)
  const reduced = useReducedMotion()
  const dot = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const on = cursor === 'custom' && contrast !== 'high'

  useEffect(() => {
    const dotElement = dot.current
    const ringElement = ring.current
    if (!on || !dotElement || !ringElement) return
    const root = document.documentElement
    const pointer = { x: 0, y: 0 }
    const trail = { x: 0, y: 0 }
    let seen = false
    let down = false
    let hover = false
    let frame = 0
    let last = 0

    const show = (visible: boolean) => {
      dotElement.dataset.shown = String(visible)
      ringElement.dataset.shown = String(visible)
    }
    // a finger or a pen: the round cursor steps aside until the mouse moves again
    const standDown = () => {
      seen = false
      show(false)
      delete root.dataset.cursorOn
    }
    const state = () => {
      ringElement.dataset.state = down ? 'down' : hover ? 'hover' : ''
    }
    // what's under the pointer: something to click grows the ring; a text field hands back to the text cursor
    const look = (target: Element | null) => {
      hover = !!target?.closest(CLICKABLE)
      show(seen && !target?.closest(TEXT))
      state()
    }
    // the ring drifts after the dot, calmly (about 1/7 s to close most of the gap; at once with reduced motion), then
    // the loop stops
    const step = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60
      last = now
      const k = reduced ? 1 : 1 - Math.exp(-dt * 7)
      trail.x += (pointer.x - trail.x) * k
      trail.y += (pointer.y - trail.y) * k
      ringElement.style.transform = `translate3d(${trail.x}px, ${trail.y}px, 0)`
      if (Math.abs(pointer.x - trail.x) + Math.abs(pointer.y - trail.y) > 0.1) frame = requestAnimationFrame(step)
      else {
        frame = 0
        last = 0
      }
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') {
        standDown()
        return
      }
      pointer.x = e.clientX
      pointer.y = e.clientY
      if (!seen) {
        seen = true
        root.dataset.cursorOn = ''
        trail.x = pointer.x
        trail.y = pointer.y
      }
      dotElement.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`
      look(e.target as Element)
      if (!frame) frame = requestAnimationFrame(step)
    }
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') {
        standDown()
        return
      }
      down = true
      state()
    }
    const onUp = () => {
      down = false
      state()
    }
    // scrolling moves the page under a still pointer, so look again at what's under it
    let scrollFrame = 0
    const onScroll = () => {
      if (!seen || scrollFrame) return
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0
        look(document.elementFromPoint(pointer.x, pointer.y))
      })
    }
    const onLeave = () => show(false)

    addEventListener('pointermove', onMove, { passive: true })
    addEventListener('pointerdown', onDown, { passive: true })
    addEventListener('pointerup', onUp, { passive: true })
    addEventListener('scroll', onScroll, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerdown', onDown)
      removeEventListener('pointerup', onUp)
      removeEventListener('scroll', onScroll)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(frame)
      cancelAnimationFrame(scrollFrame)
      delete root.dataset.cursorOn
    }
  }, [on, reduced])

  if (!on) return null
  // on <body> itself, so the inverting blend reaches everything on the page
  return createPortal(
    <>
      <div ref={ring} className="cursor-ring" data-shown="false" aria-hidden="true" />
      <div ref={dot} className="cursor-dot" data-shown="false" aria-hidden="true" />
    </>,
    document.body,
  )
}
