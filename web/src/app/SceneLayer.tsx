import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'

import type { SceneController, SceneName } from '../scene'
import { SceneContext } from './sceneContext'
import { sectionOf } from './sections'
import { useSettings } from './settingsStore'

const SKY_OF: Record<string, SceneName> = {
  home: 'hero',
  translate: 'translate',
  talk: 'talk',
  dictionary: 'dictionary',
  learn: 'learn',
  play: 'play',
  community: 'community',
  how: 'how',
  settings: 'settings',
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

// The sky and the particles behind every page. The scene's code is its own chunk, loaded after the page is up; until
// then (and on devices without WebGL) the CSS sky shows instead.
export function SceneLayer({ children }: { children: ReactNode }) {
  const skyRef = useRef<HTMLCanvasElement>(null)
  const particlesRef = useRef<HTMLCanvasElement>(null)
  const [scene, setScene] = useState<SceneController | null>(null)
  const motion = useSettings((s) => s.motion)
  const [systemReduced, setSystemReduced] = useState(prefersReducedMotion)
  const reduced = motion === 'reduced' || (motion === 'system' && systemReduced)
  const reducedAtStart = useRef(reduced) // the scene is created once, with the setting as it is then
  const { pathname } = useLocation()

  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setSystemReduced(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    let controller: SceneController | null = null
    let cancelled = false
    void import('../scene').then(({ createScene }) => {
      if (cancelled || !skyRef.current || !particlesRef.current) return
      controller = createScene(skyRef.current, particlesRef.current, { reducedMotion: reducedAtStart.current })
      if (!controller) {
        // no WebGL: the CSS sky underneath is the background
        skyRef.current.hidden = true
        particlesRef.current.hidden = true
      }
      setScene(controller)
    })
    return () => {
      cancelled = true
      controller?.dispose()
      setScene(null)
    }
  }, [])

  // later changes to reduced motion are passed on here
  useEffect(() => scene?.setReducedMotion(reduced), [scene, reduced])

  useEffect(() => {
    scene?.setSky(SKY_OF[sectionOf(pathname)] ?? 'hero')
  }, [scene, pathname])

  // The cursor: wind for the particles, a wipe through the mist, and a small pull on nearby buttons.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      scene?.pointer(e.clientX, e.clientY, true)
      if (reduced || e.pointerType !== 'mouse') return
      for (const button of document.querySelectorAll<HTMLElement>('main .btn')) {
        const r = button.getBoundingClientRect()
        if (!r.width) continue
        const dx = e.clientX - (r.left + r.width / 2)
        const dy = e.clientY - (r.top + r.height / 2)
        const near = Math.hypot(dx, dy) < Math.max(r.width, r.height) * 0.5 + 45
        button.style.transform = near ? `translate(${(dx * 0.18).toFixed(1)}px, ${(dy * 0.25).toFixed(1)}px)` : ''
      }
    }
    const leave = () => scene?.pointer(0, 0, false)
    addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', leave)
    }
  }, [scene, reduced])

  return (
    <SceneContext.Provider value={scene}>
      <canvas ref={skyRef} className="scene-canvas" aria-hidden="true" />
      <canvas ref={particlesRef} className="scene-canvas" aria-hidden="true" />
      {children}
    </SceneContext.Provider>
  )
}
