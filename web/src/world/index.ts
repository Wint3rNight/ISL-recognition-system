// The 3D world behind the home page: an evening above a sea of clouds with real mountains far away, the sun setting
// as the journey goes on, and at the end a climb out to the whole Earth at night. It stands alone: it imports no app code, and the page talks to it only through createWorld()
// and the controller it returns.

import { MathUtils, PerspectiveCamera, type Texture, Vector3 } from 'three'

import { createBirds } from './birds'
import { CloudPass } from './clouds'
import { altitude, EARTH_CENTRE, EARTH_RADIUS } from './geo'
import { createGlobe } from './globe'
import { makeCloudNoise } from './noise'
import { createPost } from './post'
import { createRig, OFFSET } from './rig'
import { createSky } from './sky'
import { createStage } from './stage'
import { aimMoon, CLIMB, CLOUD_BASE, CLOUD_TOP, ECLIPSE, MOON_DIR, NIGHT, setEvening, SPACE } from './look'
import { loadTerrain, type Terrain } from './terrain'

export interface WorldOptions {
  reducedMotion: boolean
  // the first full frame is on screen
  onReady?: () => void
  // where the whole Earth sits on screen at the end of the finale (its middle and radius, CSS pixels from the top left),
  // for the page to lay things round it; again whenever the screen changes size
  onEarth?: (disc: { x: number; y: number; radius: number }) => void
}

export interface WorldController {
  // how far the first scroll has gone, 0 (inside the clouds) to 1 (above them)
  setProgress(progress: number): void
  // how far the sideways journey has gone, 0 (the first stop) to 1 (the last)
  setJourney(journey: number): void
  // how far the finale has gone, 0 (the last stop) to 1 (the whole Earth in view, points of light coming up)
  setFinale(finale: number): void
  setReducedMotion(reduced: boolean): void
  // false while the hero is off screen: nothing is drawn
  setActive(active: boolean): void
  // whether a summit standing out of the clouds is under the point (x, y), 0 to 1 from the top left of the screen
  // (the answer comes a frame or so later: the clouds are asked how much they cover that point)
  summitAt(x: number, y: number): Promise<boolean>
  // a click at (x, y): on the geese, they scatter; on a summit, an echo spreads over the clouds from it; at night, on
  // a cloud, a flash lights it from inside, on the open sky a star shoots off from there, and on the moon an eclipse
  // starts (none of them with reduced motion; resting the mouse on the moon starts an eclipse too)
  poke(x: number, y: number): void
  dispose(): void
}

const SUMMIT_REACH = 50 // km: summits further than this can't be played with

// Null when the browser can't draw it (no WebGL2); the page's CSS sky stays instead.
export async function createWorld(canvas: HTMLCanvasElement, opts: WorldOptions): Promise<WorldController | null> {
  const stage = createStage(canvas)
  if (!stage) return null
  const noise = makeCloudNoise(stage.renderer)
  const clouds = new CloudPass(stage.camera, noise.texture)
  const birds = createBirds()
  const globe = createGlobe()
  const FRONT_GLOBE = 0
  const FRONT_BIRDS = 1
  const post = createPost(stage.renderer, stage.scene, stage.camera, [clouds], [
    { scene: globe.scene, camera: globe.camera },
    { scene: birds.scene, camera: stage.camera },
  ])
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

  // development only: ?p=0.8 holds that point of the rise, ?q=0.5 that point of the journey, ?f=0.5 that point of the
  // finale, for checking them by eye
  const search = import.meta.env.DEV ? new URLSearchParams(location.search) : null
  const heldFinale = search?.get('f') ?? null
  const preview = search?.get('p') ?? (search?.get('q') || heldFinale ? '1' : null)
  let progress = preview === null ? 0 : Number(preview)
  let journey = heldFinale ? 1 : Number(search?.get('q') ?? 0)
  let finale = Number(heldFinale ?? 0)
  let reduced = opts.reducedMotion

  // the Earth's night map is fetched once the journey is past half way (or the finale has begun), so it's there by
  // the end without slowing the start; small screens get the smaller one
  // Sending it to the graphics card takes a few tens of milliseconds (a big picture and its smaller copies), so it waits
  // for a moment the page stands still, when a missed frame doesn't show, or for the finale to start (the frame loop).
  let mapWaiting: Texture | null = null
  const needMap = () => {
    if (journey < 0.45 && finale <= 0) return
    globe.load(Math.min(innerWidth, innerHeight) < 700, (texture) => {
      mapWaiting = texture
      stage.invalidate()
    })
  }
  needMap()

  // the end of the finale, worked out on a camera of its own, for onEarth
  const endCamera = new PerspectiveCamera()
  const endRig = createRig(endCamera)
  const end = new Vector3()
  function place(width: number, height: number) {
    post.setSize(width, height)
    rig.fit(width / height)
    aimMoon(width < height ? -OFFSET : 0) // tall screens look straight at the range, not to its side
    rig.set(progress, journey, undefined, finale)
    endCamera.aspect = width / height
    endRig.fit(width / height)
    endRig.set(1, 1, undefined, 1)
    endCamera.updateMatrixWorld()
    end.copy(EARTH_CENTRE).project(endCamera)
    const seen = Math.asin(EARTH_RADIUS / endCamera.position.distanceTo(EARTH_CENTRE)) // the Earth's radius as an angle
    const radius = (Math.tan(seen) / Math.tan(MathUtils.degToRad(endCamera.fov / 2))) * (height / 2)
    opts.onEarth?.({ x: ((end.x + 1) / 2) * width, y: ((1 - end.y) / 2) * height, radius })
  }
  stage.onResize(place)
  place(stage.size.width, stage.size.height)

  // the pointer parts the near wisps and leans the camera a little; the camera also drifts slowly on its own
  const pointer = { x: 0, y: 0 }
  const lean = { x: 0, y: 0 }
  // where the mouse is (0 to 1 from the top left) while it's over the page, and how fast it's moving (screen heights
  // a second, smoothed): for the eclipse and the geese
  const mouse = { x: 0, y: 0, over: false, speed: 0 }
  const mouseBefore = { x: 0, y: 0 }
  const onPointer = (e: PointerEvent) => {
    pointer.x = (e.clientX / innerWidth) * 2 - 1
    pointer.y = (e.clientY / innerHeight) * 2 - 1
    if (e.pointerType === 'mouse') Object.assign(mouse, { x: e.clientX / innerWidth, y: e.clientY / innerHeight, over: true })
    if (!reduced) clouds.pointer(e.clientX / innerWidth, e.clientY / innerHeight)
  }
  const onLeave = () => {
    mouse.over = false
    clouds.pointerLeft()
  }
  addEventListener('pointermove', onPointer, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)

  // Where the line of sight through (x, y) first meets the mountains, within reach: steps out along it over the height map, longer steps further
  // away, then narrows down on the crossing. Whether the clouds hide that spot is for playable() to find out.
  const camera = stage.camera
  const renderer = stage.renderer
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
      if (point.y < CLOUD_BASE) return null // under the clouds: nothing down there can be seen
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

  // a summit under (x, y) that the clouds don't hide (they cover less than 40% of that point), or null
  async function playable(x: number, y: number): Promise<Vector3 | null> {
    if (reduced) return null
    const hit = summit(x, y)?.clone()
    if (!hit) return null
    return (await clouds.coverAt(renderer, x, y)) < 0.4 ? hit : null
  }

  // A point inside the cloud sea along the line of sight through (x, y), a little under its surface, if the camera is
  // above it and it isn't too far: where a flash goes.
  const FLASH_DEPTH = CLOUD_TOP - 1.6 // km
  function inCloud(x: number, y: number): Vector3 | null {
    eye.copy(camera.position)
    if (eye.y <= CLOUD_TOP) return null
    ray.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(eye).normalize()
    if (ray.y >= -1e-3) return null
    const t = (FLASH_DEPTH - eye.y) / ray.y
    return t < 45 ? eye.clone().addScaledVector(ray, t) : null
  }
  const NIGHT_FROM = 0.45 // how far into the night (look.ts) before the clouds can flash

  // now and then at night, a faint flash far off on its own: the only clue that the clouds can be clicked
  let nextFaint = 14

  // The line of sight through (x, y) if it points up into the sky, a little above the horizon, or null.
  function skyward(x: number, y: number): Vector3 | null {
    ray.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position).normalize()
    return ray.y > 0.04 ? ray.clone() : null
  }
  // A shooting star from that direction in the sky: mostly sideways, one way or the other, and a little down.
  const down = new Vector3()
  const side = new Vector3()
  const to = new Vector3()
  function shootingStar(from: Vector3, strength: number) {
    down.set(0, -1, 0).addScaledVector(from, from.y).normalize() // straight down the sky from there
    side.crossVectors(from, down)
    const length = 0.2 + Math.random() * 0.12 // radians: 11 to 18 degrees
    to.copy(from)
      .addScaledVector(side, (Math.random() < 0.5 ? -1 : 1) * length * 0.85)
      .addScaledVector(down, length * 0.5)
      .normalize()
    sky.meteor(from, to, clouds.time, strength)
  }
  // and now and then one on its own, the clue that the night sky can be clicked; the first comes soon after dark
  let nextMeteor = 6

  // The birds: once the visitor has stopped scrolling for a few seconds anywhere on the journey, in daylight or dusk,
  // a few glide down into the valley. Scrolling on leaves them behind in their valley, like everything else.
  const BIRDS_AFTER = 3 // s without scrolling
  const BIRDS_REST = 20 // s after a group has glided all the way off before the next can come (none if the visitor
  // scrolled away from them: the next stop gets its own)
  const BIRDS_UNTIL = 0.2 // how far into the night (look.ts) they still come: not at the night stops
  const seen = { progress: -1, journey: -1 }
  let still = 0 // s since the page last scrolled
  let birdsBack = 0 // from this time the next group can come
  let leftBehind = false // the visitor scrolled on while the last group was up

  // The eclipse: while the mouse rests on the moon, or for a few seconds after a tap or click on it, the Earth's
  // shadow slides over it (ECLIPSE in look.ts goes up to 1); then it slides off again.
  const MOON_REACH = Math.cos(0.0145 * 1.6) // the moon is 0.0145 radians across its middle; this counts a little past its edge
  const ECLIPSE_IN = 3.2 // s, from a full moon to all of it in the shadow
  const ECLIPSE_OUT = 2.2 // s, back again
  let eclipseHold = -1 // the shadow stays until this time, after a click on the moon
  function onMoon(x: number, y: number) {
    ray.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position).normalize()
    return ray.dot(MOON_DIR) > MOON_REACH
  }

  // the last clicked summit flashes briefly as its echo sets off
  const flash = { x: 0, z: 0, radius: 1.3, at: -1e9 }

  let disposed = false
  // Automatic quality: on a slow or busy graphics chip some frames miss the screen's refresh and the motion stutters.
  // When more than one frame in eight has done so for a second, the clouds (most of the work) go down a level of
  // resolution; once hardly any have for four seconds, up a level. Between the two it holds, so it doesn't see-saw.
  const LEVELS = [0.5, 0.42, 0.35] // the clouds' share of the screen's resolution
  let level = 0
  let missed = 0 // the share of recent frames that came late, smoothed
  let slowFor = 0
  let quickFor = 0
  stage.onFrame((dt, time) => {
    clouds.time = time
    if (dt > 0 && dt < 0.1) {
      missed += ((dt > 0.021 ? 1 : 0) - missed) * 0.05
      slowFor = missed > 0.125 ? slowFor + dt : 0
      quickFor = missed < 0.02 ? quickFor + dt : 0
      const next = slowFor > 1 ? Math.min(LEVELS.length - 1, level + 1) : quickFor > 4 ? Math.max(0, level - 1) : level
      if (next !== level) {
        level = next
        slowFor = quickFor = 0
      }
    }
    const playing = finale < 0.03 // the hidden things pause during the finale
    if (NIGHT.value < NIGHT_FROM || reduced || !playing) nextFaint = time + 8 + Math.random() * 8
    else if (time > nextFaint) {
      nextFaint = time + 11 + Math.random() * 12
      const far = inCloud(0.1 + Math.random() * 0.8, 0.6 + Math.random() * 0.25)
      if (far && far.distanceTo(camera.position) > 14) clouds.bolt(far, far.distanceTo(camera.position), true)
    }
    if (NIGHT.value < NIGHT_FROM || reduced || !playing) nextMeteor = time + 4 + Math.random() * 4
    else if (time > nextMeteor) {
      nextMeteor = time + 25 + Math.random() * 20
      const from = skyward(0.15 + Math.random() * 0.7, 0.06 + Math.random() * 0.24)
      if (from) shootingStar(from, 0.7)
    }
    sky.update(time)
    const step = Math.max(dt, 1e-3)
    const moved = Math.hypot(((mouse.x - mouseBefore.x) * innerWidth) / innerHeight, mouse.y - mouseBefore.y) / step
    mouse.speed += (moved - mouse.speed) * (1 - Math.exp(-step * 30)) // smoothed over a couple of frames only
    Object.assign(mouseBefore, { x: mouse.x, y: mouse.y })
    const scrolled = Math.abs(progress - seen.progress) > 1e-4 || Math.abs(journey - seen.journey) > 1e-4
    still = scrolled ? 0 : still + dt
    if (mapWaiting && (reduced || still > 0.6 || finale > 0.02)) {
      stage.renderer.initTexture(mapWaiting)
      mapWaiting = null
    }
    Object.assign(seen, { progress, journey })
    if (birds.flying) {
      if (scrolled) leftBehind = true
      birdsBack = leftBehind ? 0 : time + BIRDS_REST
    } else if (still >= BIRDS_AFTER && time > birdsBack && progress >= 0.98 && NIGHT.value < BIRDS_UNTIL && !reduced) {
      birds.launch(camera)
      leftBehind = false
    }
    const night = NIGHT.value >= NIGHT_FROM && !reduced
    const shade = night && (time < eclipseHold || (mouse.over && onMoon(mouse.x, mouse.y)))
    ECLIPSE.value = Math.min(1, Math.max(0, ECLIPSE.value + (shade ? dt / ECLIPSE_IN : -dt / ECLIPSE_OUT)))
    const since = time - flash.at
    terrain?.flash(flash.x, flash.z, flash.radius, since < 0 || since > 1 ? 0 : Math.min(1, since / 0.08) * (1 - since) ** 2 * 0.9)
    const k = 1 - Math.exp(-dt * 2.5)
    lean.x += (pointer.x - lean.x) * k
    lean.y += (pointer.y - lean.y) * k
    const sway = reduced ? { x: 0, y: 0 } : { x: Math.sin((time * Math.PI * 2) / 23) * 0.02 + lean.x * 0.05, y: Math.sin((time * Math.PI * 2) / 31) * 0.012 - lean.y * 0.03 }
    setEvening(journey)
    rig.set(progress, journey, sway, finale)
    // the rise's mist thins as the camera climbs; a cloud-wall cut brings its own mist and whiteout
    clouds.mist = Math.max(1 - Math.min(1, progress / 0.45) ** 2, rig.mist)
    clouds.white = rig.white
    // the clouds' resolution: the automatic level, but the lowest inside a cloud-wall cut, where the view is mist and
    // white (nothing to see the difference in) and the march has the most to do
    clouds.setResolution(rig.white > 0 || rig.mist > 0 ? LEVELS[LEVELS.length - 1] : LEVELS[level])
    birds.follow(sway.x, sway.y)
    camera.updateMatrixWorld()
    birds.update(dt, camera, mouse.over ? mouse : null)
    post.showFront(FRONT_BIRDS, birds.flying)
    // The finale: climbing past 10 km, the mountains melt into the haze; past about 20 km the sky goes black and the
    // clouds fade out too (once gone, neither is drawn at all), while the Earth fades in (globe.ts).
    const height = altitude(camera.position)
    SPACE.value = finale > 0 ? MathUtils.smoothstep(height, 15, 55) : 0
    CLIMB.value = finale > 0 ? MathUtils.smoothstep(height, 10, 30) : 0
    clouds.enabled = SPACE.value < 0.999
    if (terrain) terrain.mesh.visible = SPACE.value < 0.999
    globe.update(finale, time, camera, height, reduced)
    post.showFront(FRONT_GLOBE, finale > 0)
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
      needMap()
      stage.invalidate()
    },
    setFinale(value) {
      if (preview !== null) return
      // with reduced motion there's no climb: the last stop, or the whole Earth
      finale = reduced ? (value >= 0.5 ? 1 : 0) : value
      needMap()
      stage.invalidate()
    },
    setReducedMotion(value) {
      reduced = value
      if (reduced) {
        ECLIPSE.value = 0
        birds.stop()
      }
      stage.setAnimating(!reduced)
    },
    setActive(active) {
      stage.setActive(active)
    },
    async summitAt(x, y) {
      return (await playable(x, y)) !== null
    },
    poke(x, y) {
      if (reduced || finale >= 0.03) return
      if (birds.startle(camera, x, y)) return
      if (NIGHT.value >= NIGHT_FROM && onMoon(x, y)) {
        eclipseHold = clouds.time + 7
        return
      }
      const peak = summit(x, y)?.clone()
      void clouds.coverAt(renderer, x, y).then((cover) => {
        if (disposed) return
        if (peak && cover < 0.4) {
          const distance = peak.distanceTo(camera.position)
          clouds.echo(peak.x, peak.z, distance)
          flash.x = peak.x
          flash.z = peak.z
          flash.radius = 1.3 * Math.max(1, distance / 12) // a far summit's flash is wider, so it shows
          flash.at = clouds.time
        } else if (cover > 0.6 && NIGHT.value >= NIGHT_FROM) {
          const at = inCloud(x, y)
          if (at) clouds.bolt(at, at.distanceTo(camera.position), false)
        } else if (cover < 0.4 && NIGHT.value >= NIGHT_FROM) {
          const from = skyward(x, y)
          if (from) shootingStar(from, 1)
        }
      })
    },
    dispose() {
      disposed = true
      ECLIPSE.value = 0
      SPACE.value = 0
      CLIMB.value = 0
      removeEventListener('pointermove', onPointer)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      post.dispose()
      noise.dispose()
      birds.dispose()
      globe.dispose()
      terrain?.dispose()
      sky.dispose()
      stage.dispose()
    },
  }
}
