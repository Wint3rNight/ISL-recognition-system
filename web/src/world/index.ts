// The 3D world behind the home page: an evening above a sea of clouds with real mountains far away, the sun setting
// as the journey goes on. It stands alone: it imports no app code, and the page talks to it only through createWorld()
// and the controller it returns.

import { Vector3 } from 'three'

import { CloudPass } from './clouds'
import { makeCloudNoise } from './noise'
import { createPost } from './post'
import { createRig, OFFSET } from './rig'
import { createSky } from './sky'
import { createStage } from './stage'
import { aimMoon, CLOUD_TOP, setEvening } from './look'
import { loadTerrain, type Terrain } from './terrain'

export interface WorldOptions {
  reducedMotion: boolean
  // the first full frame is on screen
  onReady?: () => void
}

export interface WorldController {
  // how far the first scroll has gone, 0 (inside the clouds) to 1 (above them)
  setProgress(progress: number): void
  // how far the sideways journey has gone, 0 (the first stop) to 1 (the last)
  setJourney(journey: number): void
  setReducedMotion(reduced: boolean): void
  // false while the hero is off screen: nothing is drawn
  setActive(active: boolean): void
  // whether a summit standing out of the clouds is under the point (x, y), 0 to 1 from the top left of the screen
  summitAt(x: number, y: number): boolean
  // a click at (x, y): on a summit, an echo spreads over the clouds from it (not with reduced motion)
  poke(x: number, y: number): void
  dispose(): void
}

const SUMMIT_REACH = 28 // km: summits further than this can't be played with

// Null when the browser can't draw it (no WebGL2); the page's CSS sky stays instead.
export async function createWorld(canvas: HTMLCanvasElement, opts: WorldOptions): Promise<WorldController | null> {
  const stage = createStage(canvas)
  if (!stage) return null
  const noise = makeCloudNoise(stage.renderer)
  const clouds = new CloudPass(stage.camera, noise.texture)
  const post = createPost(stage.renderer, stage.scene, stage.camera, [clouds])
  stage.setDraw(() => post.render(0))

  const sky = createSky()
  stage.scene.add(sky.mesh)
  sky.follow(stage.camera)
  const rig = createRig(stage.camera)
  let terrain: Terrain | null = null
  try {
    terrain = await loadTerrain()
    stage.scene.add(terrain.mesh)
  } catch (error) {
    console.warn('The mountains did not load; the sky shows without them.', error)
  }

  // development only: ?p=0.8 holds that point of the rise, ?q=0.5 that point of the journey, for checking them by eye
  const search = import.meta.env.DEV ? new URLSearchParams(location.search) : null
  const preview = search?.get('p') ?? (search?.get('q') ? '1' : null)
  let progress = preview === null ? 0 : Number(preview)
  let journey = Number(search?.get('q') ?? 0)
  let reduced = opts.reducedMotion

  function place(width: number, height: number) {
    post.setSize(width, height)
    rig.fit(width / height)
    aimMoon(width < height ? -OFFSET : 0) // tall screens look straight at the range, not to its side
    rig.set(progress, journey)
  }
  stage.onResize(place)
  place(stage.size.width, stage.size.height)

  // the pointer parts the near wisps and leans the camera a little; the camera also drifts slowly on its own
  const pointer = { x: 0, y: 0 }
  const lean = { x: 0, y: 0 }
  const onPointer = (e: PointerEvent) => {
    pointer.x = (e.clientX / innerWidth) * 2 - 1
    pointer.y = (e.clientY / innerHeight) * 2 - 1
    if (!reduced) clouds.pointer(e.clientX / innerWidth, e.clientY / innerHeight)
  }
  const onLeave = () => clouds.pointerLeft()
  addEventListener('pointermove', onPointer, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)

  // Where the line of sight through (x, y) first meets the mountains, if that's above the clouds (so it can be seen)
  // and near enough for an echo to show (further out its rings are slivers in the haze): steps out along it over the
  // height map, longer steps further away, then narrows down on the crossing.
  const camera = stage.camera
  const eye = new Vector3()
  const ray = new Vector3()
  const point = new Vector3()
  function summit(x: number, y: number): Vector3 | null {
    if (!terrain) return null
    eye.copy(camera.position)
    ray.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(eye).normalize()
    let near = 0
    for (let t = 0.2; t < SUMMIT_REACH; t += 0.05 + t * 0.012) {
      point.copy(eye).addScaledVector(ray, t)
      if (point.y < CLOUD_TOP - 0.8) return null // down into the cloud sea (its surface is mostly below the layer's top) before reaching a peak
      if (point.y <= terrain.heightAt(point.x, point.z)) {
        let far = t
        for (let i = 0; i < 6; i++) {
          const mid = (near + far) / 2
          point.copy(eye).addScaledVector(ray, mid)
          if (point.y <= terrain.heightAt(point.x, point.z)) far = mid
          else near = mid
        }
        return point.copy(eye).addScaledVector(ray, far)
      }
      near = t
    }
    return null
  }

  // the last clicked summit flashes briefly as its echo sets off
  const flash = { x: 0, z: 0, at: -1e9 }

  let disposed = false
  stage.onFrame((dt, time) => {
    clouds.time = time
    const since = time - flash.at
    terrain?.flash(flash.x, flash.z, 1.3, since < 0 || since > 1 ? 0 : Math.min(1, since / 0.08) * (1 - since) ** 2 * 0.9)
    clouds.mist = 1 - Math.min(1, progress / 0.45) ** 2
    const k = 1 - Math.exp(-dt * 2.5)
    lean.x += (pointer.x - lean.x) * k
    lean.y += (pointer.y - lean.y) * k
    const sway = reduced ? { x: 0, y: 0 } : { x: Math.sin((time * Math.PI * 2) / 23) * 0.02 + lean.x * 0.05, y: Math.sin((time * Math.PI * 2) / 31) * 0.012 - lean.y * 0.03 }
    setEvening(journey)
    rig.set(progress, journey, sway)
  })
  stage.setAnimating(!reduced)
  void stage.drawn().then(() => {
    if (!disposed) opts.onReady?.()
  })

  return {
    setProgress(value) {
      if (preview !== null) return
      // with reduced motion there's no travel: the camera is either inside the clouds or above them
      progress = reduced ? (value >= 0.5 ? 1 : 0) : value
      stage.invalidate()
    },
    setJourney(value) {
      if (preview !== null) return
      journey = value
      stage.invalidate()
    },
    setReducedMotion(value) {
      reduced = value
      stage.setAnimating(!reduced)
    },
    setActive(active) {
      stage.setActive(active)
    },
    summitAt(x, y) {
      return !reduced && summit(x, y) !== null
    },
    poke(x, y) {
      if (reduced) return
      const hit = summit(x, y)
      if (!hit) return
      clouds.echo(hit.x, hit.z)
      flash.x = hit.x
      flash.z = hit.z
      flash.at = clouds.time
    },
    dispose() {
      disposed = true
      removeEventListener('pointermove', onPointer)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      post.dispose()
      noise.dispose()
      terrain?.dispose()
      sky.dispose()
      stage.dispose()
    },
  }
}
