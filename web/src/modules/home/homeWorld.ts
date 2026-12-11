import type { WorldController } from '../../world'

// The home page's 3D world, kept for the whole visit. Building it takes a moment (a WebGL context, its shaders, the
// mountains' heights, the cloud noise), so it's built once, the first time the home page needs it or a little after
// the site has opened on another page, and kept while the visitor is elsewhere: parked off screen, drawing nothing.
// Coming back to the home page then just moves its canvas back in.

export interface Disc {
  x: number
  y: number
  radius: number
}

export interface HomeWorld {
  readonly canvas: HTMLCanvasElement
  // null without WebGL2, or when its code couldn't be downloaded: the CSS sky stays
  readonly controller: WorldController | null
  // its first full frame has been drawn
  readonly ready: boolean
  // where the Earth ends up on screen at the end of the finale (null until known)
  readonly earth: Disc | null
  // what the home page on screen wants to hear about (replaced by each visit, cleared when it leaves)
  listen(on: { ready?: () => void; earth?: (disc: Disc) => void }): void
}

let held: Promise<HomeWorld> | null = null
let parking: HTMLDivElement | null = null

// the home world, building it if this is the first time
export function homeWorld(reducedMotion: boolean): Promise<HomeWorld> {
  held ??= build(reducedMotion)
  return held
}

// builds it ahead of time, once the browser has a quiet moment: for a visit that starts on another page, so the home
// page is there at once when they go to it
export function warmHomeWorld(reducedMotion: boolean) {
  const start = () => void homeWorld(reducedMotion)
  if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 6000 })
  else window.setTimeout(start, 3000)
}

// puts the canvas back in its hidden spot (full screen size, so it doesn't have to resize when it comes back)
export function park(canvas: HTMLCanvasElement) {
  if (!parking) {
    parking = document.createElement('div')
    parking.className = 'world-parking'
    parking.setAttribute('aria-hidden', 'true')
    document.body.append(parking)
  }
  parking.append(canvas)
}

async function build(reducedMotion: boolean): Promise<HomeWorld> {
  const canvas = document.createElement('canvas')
  canvas.className = 'world-canvas'
  park(canvas)
  let heard: { ready?: () => void; earth?: (disc: Disc) => void } = {}
  const state: { controller: WorldController | null; ready: boolean; earth: Disc | null } = { controller: null, ready: false, earth: null }
  try {
    const { createWorld } = await import('../../world')
    state.controller = await createWorld(canvas, {
      reducedMotion,
      onReady: () => {
        state.ready = true
        canvas.dataset.ready = '' // fades in (the styles)
        heard.ready?.()
        // built ahead and still parked: it can stop drawing now (stopping before its first frame would leave it
        // waiting for that frame forever)
        if (canvas.parentElement === parking) state.controller?.setActive(false)
      },
      onEarth: (disc) => {
        state.earth = disc
        heard.earth?.(disc)
      },
    })
  } catch {
    // the 3D code couldn't be downloaded (offline, say)
  }
  if (!state.controller) canvas.hidden = true
  return {
    canvas,
    get controller() {
      return state.controller
    },
    get ready() {
      return state.ready
    },
    get earth() {
      return state.earth
    },
    listen(on) {
      heard = on
    },
  }
}

// while developing, a changed module would build a second world next to the first: take the old one down
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    void held?.then((world) => {
      world.controller?.dispose()
      world.canvas.remove()
    })
    parking?.remove()
    held = null
    parking = null
  })
}
