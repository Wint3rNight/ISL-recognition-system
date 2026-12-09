import { createContext, useContext, useEffect, type RefObject } from 'react'

import type { SceneController, ShapeKey } from '../scene'

// The scene's controller, or null while it loads (or if the device can't draw it).
export const SceneContext = createContext<SceneController | null>(null)

export function useScene(): SceneController | null {
  return useContext(SceneContext)
}

// Gives a page its particle shape, filling the box of `anchor`. When the page goes, the shape goes with it: the next
// page's shape takes over (the particles fly across), or they fade if it has none.
export function useSceneShape(key: ShapeKey | null, anchor: RefObject<HTMLElement | null>): void {
  const scene = useScene()
  useEffect(() => {
    if (!scene) return
    scene.setShape(key, anchor.current)
    return () => scene.setShape(null, null)
  }, [scene, key, anchor])
}
