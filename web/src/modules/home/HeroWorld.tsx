import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

import { useReducedMotion } from '../../app/useReducedMotion'
import type { WorldController } from '../../world'
import { DARK_FROM } from './stops'

// The home page's background: a CSS sky that shows at once, and the 3D world over it (clouds and mountains). The
// world's code loads once the browser is idle and fades in on its first frame. The page's scroll drives it:
//   the tall `rise` section: how far it has scrolled (0 to 1) moves the camera up through the clouds, and goes to the
//   page's styles as --p, which moves the text;
//   the `journey` section after it: the stops and the camera move on to the next together, steadily with the scroll;
//   the stop shown (with the fraction of the way to the next) goes to the styles as --s, which slides the track. The
//   sun sets along the way; from the first dark stop the page turns to its dark glass;
//   the `finale` section after that: from the moment it scrolls into view to its end (0 to 1), the camera climbs out
//   to the whole Earth; it goes to the styles as --f, and data-arrived says when its closing line can show.
// Scrolling is smoothed on this page (Lenis), and free: nothing holds the page at a stop. Instead, once the page has
// stood still for a moment somewhere between two resting places (the top, the end of the rise, each stop, the whole
// Earth), it glides to one of them, so you never stay stuck inside a cloud-wall cut or halfway through a move. None of
// this with reduced motion; there the stops stack instead.
const SETTLE_MS = 800 // how long the page has to stand still before it glides: long enough that trackpad momentum has
// died away and it doesn't grab mid-gesture, short enough that it feels like it noticed you stopped
const LONG = 1.25 // screens: between resting places further apart than this, it glides the way you were scrolling
// (not back to the nearer one, which could undo most of the climb you just watched)...
const NUDGE = 0.4 // screens: ...unless you've only nudged it this far from one of them, which it goes back to
// what counts as the page rather than the world behind it: pointing or clicking here never plays with the world
const PAGE = 'a, button, input, select, textarea, label, .panel, .stop-preview, .hero-copy, .hero-reveal, .journey-dots, header, nav, dialog, .tabbar'

export function HeroWorld({
  rise,
  journey,
  finale,
  stops,
}: {
  rise: RefObject<HTMLElement | null>
  journey: RefObject<HTMLElement | null>
  finale: RefObject<HTMLElement | null>
  stops: number
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<WorldController | null>(null)
  const [ready, setReady] = useState(false)
  const reduced = useReducedMotion()
  const reducedNow = useRef(reduced)
  const progress = useRef(0)
  const along = useRef(0)
  const climbed = useRef(0)
  const onScreen = useRef(new Set<Element>())

  // dark text on this bright sky, and light text once the journey has gone into the night (set as it scrolls,
  // below): the page's styles switch on data-scene
  useLayoutEffect(() => {
    const root = document.documentElement
    const before = root.dataset.scene
    root.dataset.scene = 'light'
    return () => {
      if (before === undefined) delete root.dataset.scene
      else root.dataset.scene = before
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    let controller: WorldController | null = null
    const start = async () => {
      let createWorld: typeof import('../../world').createWorld
      try {
        ;({ createWorld } = await import('../../world'))
      } catch {
        return // the 3D code couldn't be downloaded (offline, say): the CSS sky stays
      }
      if (cancelled || !canvas.current) return
      const element = canvas.current
      controller = await createWorld(element, {
        reducedMotion: reducedNow.current,
        onReady: () => setReady(true),
        // where the Earth ends up on screen: the finale lays its ring of links round it
        onEarth: ({ x, y, radius }) => {
          const element = finale.current
          if (!element) return
          element.style.setProperty('--earth-x', `${x.toFixed(1)}px`)
          element.style.setProperty('--earth-y', `${y.toFixed(1)}px`)
          element.style.setProperty('--earth-r', `${radius.toFixed(1)}px`)
        },
      })
      if (cancelled) {
        controller?.dispose()
        return
      }
      if (!controller) {
        element.hidden = true // no WebGL2: the CSS sky stays
        return
      }
      controller.setProgress(progress.current)
      controller.setJourney(along.current)
      controller.setFinale(climbed.current)
      controller.setActive(onScreen.current.size > 0)
      world.current = controller
    }
    const idle = window.requestIdleCallback?.(() => void start(), { timeout: 1500 })
    const timer = idle === undefined ? window.setTimeout(() => void start(), 200) : undefined
    return () => {
      cancelled = true
      if (idle !== undefined) window.cancelIdleCallback(idle)
      window.clearTimeout(timer)
      controller?.dispose()
      world.current = null
    }
  }, [finale])

  useEffect(() => {
    reducedNow.current = reduced
    world.current?.setReducedMotion(reduced)
  }, [reduced])

  // how far the rise and the journey have scrolled, once per frame while scrolling
  useEffect(() => {
    const riseElement = rise.current
    const journeyElement = journey.current
    const finaleElement = finale.current
    if (!riseElement || !journeyElement || !finaleElement) return
    let frame = 0
    const share = (element: HTMLElement) => {
      const box = element.getBoundingClientRect()
      const span = box.height - innerHeight
      return span > 0 ? Math.min(1, Math.max(0, -box.top / span)) : 0
    }
    const measure = () => {
      frame = 0
      const p = share(riseElement)
      progress.current = p
      // with reduced motion the text swaps at the middle instead of moving
      riseElement.style.setProperty('--p', (reduced ? (p >= 0.5 ? 1 : 0) : p).toFixed(4))
      world.current?.setProgress(p)
      let shown: number
      if (reduced) {
        // the stops are stacked: the one across the middle of the screen
        const cards = journeyElement.querySelectorAll('.stop')
        shown = 0
        cards.forEach((card, i) => {
          if (card.getBoundingClientRect().top < innerHeight / 2) shown = i
        })
      } else {
        shown = share(journeyElement) * (stops - 1)
      }
      journeyElement.style.setProperty('--s', shown.toFixed(4))
      const scene = shown >= DARK_FROM - 0.5 ? 'dark' : 'light'
      if (document.documentElement.dataset.scene !== scene) document.documentElement.dataset.scene = scene
      along.current = shown / (stops - 1)
      world.current?.setJourney(along.current)
      // the finale: from when its section comes up from the bottom of the screen to when its end reaches it
      const box = finaleElement.getBoundingClientRect()
      const f = Math.min(1, Math.max(0, (innerHeight - box.top) / box.height))
      climbed.current = f
      finaleElement.style.setProperty('--f', (reduced ? (f > 0.25 ? 1 : 0) : f).toFixed(4))
      const arrived = reduced ? f > 0.25 : f > 0.78
      finaleElement.setAttribute('data-arrived', String(arrived))
      // once the Earth is there, its ring of links stands in for the bar at the top (the styles hide the bar's links
      // on data-finale, but keep the emergency card)
      if (arrived) document.documentElement.dataset.finale = 'arrived'
      else delete document.documentElement.dataset.finale
      world.current?.setFinale(f)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onScroll)
    return () => {
      removeEventListener('scroll', onScroll)
      removeEventListener('resize', onScroll)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset.finale
    }
  }, [rise, journey, finale, stops, reduced])

  // smooth scrolling on this page, and the glide to a resting place once the page stands still
  useEffect(() => {
    const riseElement = rise.current
    const journeyElement = journey.current
    const finaleElement = finale.current
    if (reduced || !riseElement || !journeyElement || !finaleElement) return
    const lenis = new Lenis({ autoRaf: true, lerp: 0.07 })
    // where the page rests, as scroll positions: the top (inside the clouds), the end of the rise, each stop, and
    // the end of the finale (the whole Earth); past that (the credits) it scrolls freely
    const rests = () => {
      const top = (element: HTMLElement) => element.getBoundingClientRect().top + scrollY
      const points = [0, top(riseElement) + riseElement.offsetHeight - innerHeight]
      const journeyTop = top(journeyElement)
      const span = journeyElement.offsetHeight - innerHeight
      for (let k = 0; k < stops; k++) points.push(journeyTop + (span * k) / (stops - 1))
      points.push(top(finaleElement) + finaleElement.offsetHeight - innerHeight)
      return points
    }
    let timer = 0
    let last = scrollY
    let way = 1 // which way the page last moved: 1 down, -1 up
    let pressed = false
    const glide = () => {
      // not while a finger or the mouse is down (dragging the scroll bar, selecting), or while typing
      if (pressed || getSelection()?.toString() || document.activeElement?.matches('input, textarea, select, [contenteditable]')) return
      const y = scrollY
      const points = rests()
      if (y > points[points.length - 1] + 2) return
      const after = points.findIndex((point) => point > y + 1)
      if (after <= 0) return // at a resting place already (or above the first)
      const before = points[after - 1]
      if (y - before < 2) return
      const next = points[after]
      const nearer = y - before < next - y ? before : next
      const long = next - before > LONG * innerHeight && Math.abs(y - nearer) > NUDGE * innerHeight
      const target = long ? (way > 0 ? next : before) : nearer
      // slow and soft: longer for a longer way, but never a long wait
      const duration = Math.min(2.4, 0.9 + (0.5 * Math.abs(target - y)) / innerHeight)
      lenis.scrollTo(target, { duration, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2) })
    }
    const onScroll = () => {
      if (scrollY !== last) way = scrollY > last ? 1 : -1
      last = scrollY
      clearTimeout(timer)
      timer = window.setTimeout(glide, SETTLE_MS)
    }
    const onDown = () => {
      pressed = true
      clearTimeout(timer)
    }
    const onUp = () => {
      pressed = false
      onScroll()
    }
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('pointerdown', onDown, { passive: true })
    addEventListener('pointerup', onUp, { passive: true })
    addEventListener('pointercancel', onUp, { passive: true })
    return () => {
      clearTimeout(timer)
      removeEventListener('scroll', onScroll)
      removeEventListener('pointerdown', onDown)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onUp)
      lenis.destroy()
    }
  }, [rise, journey, finale, stops, reduced])

  // The hidden things in the world: over a summit the round cursor shows there's something to play with (data-cursor-play
  // on <html>), and a click there sends an echo over the clouds. Only over open sky, never over the page's own parts.
  useEffect(() => {
    const root = document.documentElement
    const open = (target: EventTarget | null) => target instanceof Element && !target.closest(PAGE)
    let last: { x: number; y: number; target: EventTarget | null } | null = null
    let frame = 0
    let asked = 0
    const show = (playable: boolean) => {
      if (playable) root.dataset.cursorPlay = ''
      else delete root.dataset.cursorPlay
    }
    const hint = () => {
      frame = 0
      const at = last
      const ask = ++asked
      if (!at || !open(at.target) || !world.current) return show(false)
      // the world answers a frame or so later; only the newest answer counts
      void world.current.summitAt(at.x / innerWidth, at.y / innerHeight).then((playable) => {
        if (ask === asked) show(playable)
      })
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      last = { x: e.clientX, y: e.clientY, target: e.target }
      if (!frame) frame = requestAnimationFrame(hint)
    }
    // scrolling moves the world under a still pointer
    const onScroll = () => {
      if (last && !frame) frame = requestAnimationFrame(hint)
    }
    const onClick = (e: MouseEvent) => {
      if (!open(e.target) || getSelection()?.toString()) return
      world.current?.poke(e.clientX / innerWidth, e.clientY / innerHeight)
    }
    addEventListener('pointermove', onMove, { passive: true })
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('click', onClick)
    return () => {
      removeEventListener('pointermove', onMove)
      removeEventListener('scroll', onScroll)
      removeEventListener('click', onClick)
      cancelAnimationFrame(frame)
      delete root.dataset.cursorPlay
    }
  }, [])

  // nothing drawn once the rise, the journey and the finale are scrolled past
  useEffect(() => {
    const elements = [rise.current, journey.current, finale.current].filter((e): e is HTMLElement => e !== null)
    const seen = onScreen.current
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) seen.add(entry.target)
        else seen.delete(entry.target)
      }
      world.current?.setActive(seen.size > 0)
    })
    for (const element of elements) observer.observe(element)
    return () => observer.disconnect()
  }, [rise, journey, finale])

  return (
    <div className="home-sky" aria-hidden="true">
      <canvas ref={canvas} className="world-canvas" data-ready={ready || undefined} />
    </div>
  )
}
