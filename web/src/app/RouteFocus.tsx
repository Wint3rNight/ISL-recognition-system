import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

// After moving to another page, focus goes to its heading, so a screen reader announces the new page and Tab starts
// from the top of it. The page first opened is left alone: it compares against the last path, not a "first run" flag.
export function RouteFocus() {
  const { pathname } = useLocation()
  const last = useRef(pathname)
  useEffect(() => {
    if (pathname === last.current) return
    last.current = pathname
    const heading = document.querySelector<HTMLElement>('main h1')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}
