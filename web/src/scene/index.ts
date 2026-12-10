// The scene behind every page: the sky and the particles. Pages tell it which sky to show and which shape the particles
// should take, and where (an element on the page whose box the shape fills). Everything else, the morphing between
// shapes, the cursor's wind and wipe, the light changing between sections, happens in here.

import { GESTURES, handJoints, type Joints } from './hand'
import { clamp, lerp, smooth } from './math'
import { CAMZ, Particles, TANH, type Slot } from './particles'
import { mixScene, SCENES, type Scene, type SceneName } from './scenes'
import { SHAPES, shapeVersion, type FillContext, type ShapeKey } from './shapes'
import { Sky } from './sky'
import { Trail } from './trail'

export type { Joints } from './hand'
export type { SceneName } from './scenes'
export type { ShapeKey } from './shapes'

export interface SceneController {
  setSky(name: SceneName, ms?: number): void
  setShape(key: ShapeKey | null, anchor: HTMLElement | null): void
  setHands(hands: Joints[] | null): void
  pointer(x: number, y: number, on: boolean): void
  burst(): void
  setReducedMotion(reduced: boolean): void
  // false: stop drawing and hide the canvases (a page with its own background); true: draw again
  setVisible(visible: boolean): void
  dispose(): void
}

export interface SceneOptions {
  reducedMotion: boolean
  // false to start hidden (the first page has its own background); see setVisible
  visible?: boolean
}

type Xform = { x: number; y: number; s: number; aspect: number }

// Returns null when neither canvas can draw (no WebGL): the CSS sky underneath stays and the page works the same.
export function createScene(skyCanvas: HTMLCanvasElement, particleCanvas: HTMLCanvasElement, opts: SceneOptions): SceneController | null {
  const sky = Sky.create(skyCanvas)
  const parts = Particles.create(particleCanvas)
  if (!sky && !parts) return null
  if (!sky) skyCanvas.hidden = true
  if (!parts) particleCanvas.hidden = true

  const trail = new Trail()
  const slots: Slot[] = parts ? [parts.makeSlot(), parts.makeSlot()] : []
  let reduced = opts.reducedMotion
  let clock = 0
  let last = performance.now()
  let frame = 0
  let raf = 0
  let running = false
  let visible = opts.visible ?? true
  if (!visible) skyCanvas.hidden = particleCanvas.hidden = true

  // the light: where it is now and where it's going
  let sceneNow: Scene = SCENES.hero
  let sceneTween: { from: Scene; to: Scene; start: number; ms: number } | null = null

  // the shape: what the particles are forming, where, and the one they're leaving
  let target: { key: ShapeKey; anchor: HTMLElement | null } | null = null
  let lastShown: { key: string; xf: Xform } | null = null
  let morph: { key: string; xf: Xform; start: number } | null = null
  let fade = 0
  let fadeTarget = 0
  let burstLevel = 0
  let liveHands: Joints[] | null = null

  // the pointer: a wind for the particles and a wipe for the mist
  const pointerState = { x: -1e4, y: -1e4, on: false, speed: 0, lastX: 0, lastY: 0, lastT: 0 }
  let lastWipe: { x: number; y: number } | null = null
  let wind = 0
  const mouseWorld = new Float32Array(2)
  const flow = new Float32Array(2)

  const worldPerPixel = () => (2 * CAMZ * TANH) / innerHeight
  function xformOf(el: HTMLElement | null, fallback?: Xform): Xform {
    const r = el?.getBoundingClientRect()
    if (!r || !r.height) return fallback ?? { x: 0, y: 0, s: 1, aspect: innerWidth / innerHeight }
    const k = worldPerPixel()
    return { x: (r.left + r.width / 2 - innerWidth / 2) * k, y: -(r.top + r.height / 2 - innerHeight / 2) * k, s: (r.height / 2) * k, aspect: r.width / r.height }
  }

  function handsFor(arg: string): Joints[] {
    const t = reduced ? 0.6 : clock
    if (arg === 'hero') return [handJoints(GESTURES.wave(t))]
    let hands: Joints[]
    if (arg === 'live' && liveHands?.length) hands = liveHands
    else if (arg === 'hello') hands = [handJoints(GESTURES.hello(t))]
    else hands = [handJoints(GESTURES.rest(t))]
    // on the pages the hand moves around more, so it's a little smaller to stay inside its frame
    return hands.map((J) => J.map(([x, y, z]) => [x * 0.8, y * 0.8 + 0.1, z * 0.8]))
  }

  // Fills a slot with a shape (once per frame at most), reusing a slot that already holds it when there is one.
  function slotFor(key: string, aspect: number, avoid: Slot | null, keep: string): Slot {
    let slot = slots.find((s) => s.key === key && s !== avoid)
    if (!slot) {
      slot = slots.find((s) => s !== avoid && s.key !== keep) ?? slots.find((s) => s !== avoid) ?? slots[0]
      slot.key = key
      slot.filledAt = -1
    }
    const [name, arg = ''] = key.split(':')
    const shape = SHAPES[name]
    const version = shapeVersion[name] ?? 0
    const stale = shape.animated || slot.filledAt < 0 || Math.abs(slot.aspect - aspect) > 0.02 || slot.version !== version
    if (stale && slot.filledAt !== frame && parts) {
      const ctx: FillContext = { t: reduced ? 0.6 : clock, aspect, arg, hands: name === 'hand' ? handsFor(arg) : [], speakLevel: 0, hoverCluster: -1 }
      shape.fill(slot.pos, slot.col, ctx)
      parts.upload(slot)
      slot.filledAt = frame
      slot.aspect = aspect
      slot.version = version
    }
    return slot
  }

  // Light text on dark skies, dark text on light ones: the page's styles switch on data-scene.
  let darkNow: boolean | null = null
  function applyMode(sc: Scene) {
    const dark = sc.dark > 0.5
    if (dark === darkNow) return
    darkNow = dark
    document.documentElement.dataset.scene = dark ? 'dark' : 'light'
  }

  function draw(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    frame++
    if (!reduced) clock += dt
    burstLevel *= Math.exp(-dt * 3)

    let sc = sceneNow
    if (sceneTween) {
      const p = reduced ? 1 : clamp((now - sceneTween.start) / sceneTween.ms, 0, 1)
      sc = mixScene(sceneTween.from, sceneTween.to, smooth(p))
      if (p >= 1) sceneTween = null
    }
    sceneNow = sc
    applyMode(sc)

    trail.fade(dt)
    if (sky) {
      if (trail.dirty) {
        sky.uploadTrail(trail.canvas)
        trail.dirty = false
      }
      flow[0] = 0
      flow[1] = -scrollY * 0.0011 // the clouds move up as the page scrolls down
      sky.draw(sc, reduced ? 20 : clock, flow)
    }

    if (parts && slots.length) {
      // A box the page's CSS hides (display: none, like the dictionary's orb on phones) means no shape right now.
      const hiddenAnchor = !!target?.anchor && target.anchor.getClientRects().length === 0
      const goal = hiddenAnchor ? 0 : fadeTarget
      fade = reduced ? goal : fade + (goal - fade) * (1 - Math.exp(-dt * 3))
      if ((!target || hiddenAnchor) && fade < 0.002) {
        parts.draw(slots[0], slots[0], { xf: [0, 0, 1, 0], xt: [0, 0, 1, 0], mix: 0, time: clock, burst: 0, wind: 0, mouse: mouseWorld, gain: 1, tint: 0, mist: sc.mist, fade: 0, lit: sc.lit, shade: sc.shade, calm: 0 })
        return
      }
      const to = target ?? { key: (lastShown?.key ?? 'orb:0') as ShapeKey, anchor: null }
      const xt = xformOf(to.anchor, lastShown?.xf)
      let fromKey: string = to.key
      let xf = xt
      let mix = 0
      if (morph) {
        const p = reduced ? 1 : clamp((now - morph.start) / 1300, 0, 1)
        fromKey = morph.key
        xf = morph.xf
        mix = smooth(p)
        if (p >= 1) morph = null
      }
      const a = slotFor(fromKey, xf.aspect, null, to.key)
      const b = fromKey === to.key ? a : slotFor(to.key, xt.aspect, a, fromKey)
      const shapeOf = (key: string) => SHAPES[key.split(':')[0]]
      lastShown = mix < 0.5 ? { key: fromKey, xf } : { key: to.key, xf: xt }
      wind += ((pointerState.on ? pointerState.speed : 0) - wind) * (1 - Math.exp(-dt * 4))
      const k = worldPerPixel()
      mouseWorld[0] = pointerState.on ? (pointerState.x - innerWidth / 2) * k : 1e4
      mouseWorld[1] = pointerState.on ? -(pointerState.y - innerHeight / 2) * k : 1e4
      parts.draw(a, b, {
        xf: [xf.x, xf.y, xf.s, 0],
        xt: [xt.x, xt.y, xt.s, 0],
        mix,
        time: clock,
        burst: burstLevel,
        wind,
        mouse: mouseWorld,
        gain: lerp(shapeOf(fromKey).gain, shapeOf(to.key).gain, mix),
        tint: lerp(shapeOf(fromKey).tint, shapeOf(to.key).tint, mix),
        mist: sc.mist,
        fade,
        lit: sc.lit,
        shade: sc.shade,
        calm: reduced ? 0 : 1,
      })
    }
  }

  // ---- when to draw: every frame while the tab is visible, or just once per change with reduced motion ----
  function loop(now: number) {
    draw(now)
    raf = running ? requestAnimationFrame(loop) : 0
  }
  function start() {
    if (running || reduced || document.hidden || !visible) return
    running = true
    last = performance.now()
    raf = requestAnimationFrame(loop)
  }
  function stop() {
    running = false
    cancelAnimationFrame(raf)
    raf = 0
  }
  let pendingOne = 0
  function drawOnce() {
    if (running || pendingOne || !visible) return
    pendingOne = requestAnimationFrame((now) => {
      pendingOne = 0
      draw(now)
    })
  }
  const redraw = () => (running ? undefined : drawOnce())

  function resize() {
    trail.resize()
    sky?.resize()
    parts?.resize()
    redraw()
  }
  const onVisibility = () => (document.hidden ? stop() : start())
  const onScroll = () => redraw()
  addEventListener('resize', resize)
  addEventListener('scroll', onScroll, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  resize()
  start()
  drawOnce()

  return {
    setSky(name, ms = 1200) {
      const to = SCENES[name]
      sceneTween = { from: sceneNow, to, start: performance.now(), ms }
      redraw()
    },
    setShape(key, anchor) {
      if (key === target?.key && anchor === target?.anchor) return
      if (key && lastShown && fade > 0.05 && lastShown.key !== key) {
        // the particles leave their shape and fly to the new one
        morph = { key: lastShown.key, xf: lastShown.xf, start: performance.now() }
        burstLevel = Math.max(burstLevel, 0.35)
      }
      target = key ? { key, anchor } : null
      fadeTarget = key ? 1 : 0
      redraw()
    },
    setHands(hands) {
      liveHands = hands
    },
    pointer(x, y, on) {
      if (!on) {
        pointerState.on = false
        lastWipe = null
        return
      }
      const now = performance.now()
      const dt = Math.max(1, now - pointerState.lastT)
      pointerState.speed = Math.min(3, Math.hypot(x - pointerState.lastX, y - pointerState.lastY) / dt)
      pointerState.lastX = pointerState.x = x
      pointerState.lastY = pointerState.y = y
      pointerState.lastT = now
      pointerState.on = true
      if (reduced) return
      // wipe the mist along the path since the last move, so a fast stroke leaves a line, not dots
      if (lastWipe) {
        const dist = Math.hypot(x - lastWipe.x, y - lastWipe.y)
        const steps = Math.min(30, Math.ceil(dist / 14))
        for (let i = 1; i <= steps; i++) trail.stamp(lerp(lastWipe.x, x, i / steps), lerp(lastWipe.y, y, i / steps), 75, 0.2)
      }
      lastWipe = { x, y }
    },
    burst() {
      if (!reduced) burstLevel = 1
    },
    setVisible(value) {
      if (value === visible) return
      visible = value
      if (sky) skyCanvas.hidden = !visible
      if (parts) particleCanvas.hidden = !visible
      if (visible) {
        start()
        drawOnce()
      } else {
        stop()
        cancelAnimationFrame(pendingOne)
        pendingOne = 0
      }
    },
    setReducedMotion(value) {
      if (value === reduced) return
      reduced = value
      if (reduced) {
        stop()
        drawOnce()
      } else start()
    },
    dispose() {
      stop()
      cancelAnimationFrame(pendingOne)
      removeEventListener('resize', resize)
      removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', onVisibility)
      delete document.documentElement.dataset.scene
      sky?.dispose()
      parts?.dispose()
    },
  }
}
