// The renderer, the camera and the loop that draws the world.
//
// It draws every frame only while the world is on screen, the tab is visible and motion is allowed. Otherwise it
// draws one frame per change (a resize, something loaded), so a still page costs nothing.

import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'

export interface Stage {
  readonly renderer: WebGLRenderer
  readonly scene: Scene
  readonly camera: PerspectiveCamera
  readonly size: { width: number; height: number }
  // runs before each frame with the seconds since the last frame and the world's clock (stopped while not animating)
  onFrame(update: (dt: number, time: number) => void): void
  onResize(update: (width: number, height: number) => void): void
  // replaces the plain render of the scene (the post effects use it)
  setDraw(draw: () => void): void
  setActive(active: boolean): void
  setAnimating(animating: boolean): void
  // draw one frame soon, for a change while nothing is animating
  invalidate(): void
  // resolves once the next frame has been drawn
  drawn(): Promise<void>
  dispose(): void
}

const MAX_PIXEL_RATIO = 1.75

// Null when the browser can't give a WebGL2 context. It asks for the faster graphics chip where a computer has two
// (browsers on Macs, for one, switch to it for this; on Linux the browser picks one when it starts, so it's up to them).
export function createStage(canvas: HTMLCanvasElement): Stage | null {
  const context = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' })
  if (!context) return null
  const renderer = new WebGLRenderer({ canvas, context, antialias: false, alpha: false })
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO))
  const scene = new Scene()
  const camera = new PerspectiveCamera(30, 1, 0.05, 100)
  const size = { width: 1, height: 1 }

  const updates: ((dt: number, time: number) => void)[] = []
  const resizes: ((width: number, height: number) => void)[] = []
  let waiting: (() => void)[] = []
  let draw = () => renderer.render(scene, camera)
  let active = true
  let animating = true
  let time = 0
  let last = performance.now()
  let raf = 0
  let pending = 0

  function frame(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (animating) time += dt
    for (const update of updates) update(animating ? dt : 0, time)
    draw()
    if (import.meta.env.DEV) {
      const w = window as unknown as { __worldFrames?: number }
      w.__worldFrames = (w.__worldFrames ?? 0) + 1
    }
    const done = waiting
    waiting = []
    for (const resolve of done) resolve()
  }

  const running = () => active && animating && !document.hidden
  function loop(now: number) {
    frame(now)
    raf = running() ? requestAnimationFrame(loop) : 0
  }
  function sync() {
    if (running() && !raf) {
      last = performance.now()
      raf = requestAnimationFrame(loop)
    } else if (!running() && raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
  }
  function invalidate() {
    if (raf || pending) return
    pending = requestAnimationFrame((now) => {
      pending = 0
      last = now
      frame(now)
    })
  }

  function resize() {
    const width = Math.max(1, canvas.clientWidth)
    const height = Math.max(1, canvas.clientHeight)
    if (width === size.width && height === size.height) return
    size.width = width
    size.height = height
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    for (const update of resizes) update(width, height)
    invalidate()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  const onVisibility = () => sync()
  document.addEventListener('visibilitychange', onVisibility)
  resize()

  return {
    renderer,
    scene,
    camera,
    size,
    onFrame: (update) => void updates.push(update),
    onResize: (update) => void resizes.push(update),
    setDraw(next) {
      draw = next
      invalidate()
    },
    setActive(value) {
      active = value
      sync()
      if (active) invalidate()
    },
    setAnimating(value) {
      animating = value
      sync()
      invalidate()
    },
    invalidate,
    drawn() {
      invalidate()
      return new Promise((resolve) => waiting.push(resolve))
    },
    dispose() {
      cancelAnimationFrame(raf)
      cancelAnimationFrame(pending)
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
