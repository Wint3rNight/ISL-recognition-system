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
//   the `journey` section after it: each stop holds still for the first part of its scroll, then the stops and the
//   camera ease on to the next together; the stop shown (with the fraction of the way to the next) goes to the styles
//   as --s, which slides the track. The sun sets along the way; from the first dark stop the page turns to its dark
//   glass.
// Scrolling is smoothed on this page (Lenis), not with reduced motion; with reduced motion the stops stack instead.
const HOLD = 0.15 // of each stop's scroll spent standing still: short, so the scroll feels continuous, but you always come to rest at a stop (never inside a cloud-wall cut)
// what counts as the page rather than the world behind it: pointing or clicking here never plays with the world
const PAGE = 'a, button, input, select, textarea, label, .panel, .stop-preview, .hero-copy, .hero-reveal, .journey-dots, header, nav, dialog, .tabbar'

export function HeroWorld({ rise, journey, stops }: { rise: RefObject<HTMLElement | null>; journey: RefObject<HTMLElement | null>; stops: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<WorldController | null>(null)
  const [ready, setReady] = useState(false)
  const reduced = useReducedMotion()
  const reducedNow = useRef(reduced)
  const progress = useRef(0)
  const along = useRef(0)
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
      controller = await createWorld(element, { reducedMotion: reducedNow.current, onReady: () => setReady(true) })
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
  }, [])

  useEffect(() => {
    reducedNow.current = reduced
    world.current?.setReducedMotion(reduced)
  }, [reduced])

  // how far the rise and the journey have scrolled, once per frame while scrolling
  useEffect(() => {
    const riseElement = rise.current
    const journeyElement = journey.current
    if (!riseElement || !journeyElement) return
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
        const s = share(journeyElement) * (stops - 1)
        const whole = Math.min(Math.floor(s), stops - 1)
        const move = Math.min(1, Math.max(0, (s - whole - HOLD) / (1 - HOLD)))
        shown = whole + move * move * (3 - 2 * move)
      }
      journeyElement.style.setProperty('--s', shown.toFixed(4))
      const scene = shown >= DARK_FROM - 0.5 ? 'dark' : 'light'
      if (document.documentElement.dataset.scene !== scene) document.documentElement.dataset.scene = scene
      along.current = shown / (stops - 1)
      world.current?.setJourney(along.current)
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
    }
  }, [rise, journey, stops, reduced])

  // smooth scrolling on this page
  useEffect(() => {
    if (reduced) return
    const lenis = new Lenis({ autoRaf: true, lerp: 0.1 })
    return () => lenis.destroy()
  }, [reduced])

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

  // nothing drawn once the rise and the journey are scrolled past
  useEffect(() => {
    const elements = [rise.current, journey.current].filter((e): e is HTMLElement => e !== null)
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
  }, [rise, journey])

  return (
    <div className="home-sky" aria-hidden="true">
      <canvas ref={canvas} className="world-canvas" data-ready={ready || undefined} />
    </div>
  )
}
