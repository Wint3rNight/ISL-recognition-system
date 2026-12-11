import { useEffect, useState } from 'react'

import { useSettings } from './settingsStore'

function systemPrefersReduced(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

// True when motion should be kept down: the Motion setting says so, or it's left to the system and the system says so.
export function useReducedMotion(): boolean {
  const motion = useSettings((s) => s.motion)
  const [system, setSystem] = useState(systemPrefersReduced)
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setSystem(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return motion === 'reduced' || (motion === 'system' && system)
}

// The same, read once outside a component (for things started once, that later changes are passed on to anyway).
export function reducedMotionNow(): boolean {
  const motion = useSettings.getState().motion
  return motion === 'reduced' || (motion === 'system' && systemPrefersReduced())
}
