import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router'

import i18n from '../i18n'
import { warmHomeWorld } from '../modules/home/homeWorld'
import { Toaster } from '../ui/Toast'
import { applySettings } from './applySettings'
import { finishBoot } from './boot'
import { Cursor } from './Cursor'
import { EmergencyCard } from './EmergencyCard'
import { RouteFocus } from './RouteFocus'
import { SceneLayer } from './SceneLayer'
import { sectionOf } from './sections'
import { useSettings } from './settingsStore'
import { SkipLink } from './SkipLink'
import { TabBar } from './TabBar'
import { TopBar } from './TopBar'
import { reducedMotionNow } from './useReducedMotion'

// The frame around every page. It also writes the settings and the current section onto <html>, where the styles
// pick them up (text size, contrast, motion, the section's sky).
export function Layout() {
  const { pathname } = useLocation()
  const settings = useSettings()
  const [emergency, setEmergency] = useState(false)

  useEffect(() => {
    applySettings({ textSize: settings.textSize, contrast: settings.contrast, motion: settings.motion, handedness: settings.handedness, language: settings.language, cursor: settings.cursor })
    if (i18n.language !== settings.language) void i18n.changeLanguage(settings.language)
  }, [settings.textSize, settings.contrast, settings.motion, settings.handedness, settings.language, settings.cursor])

  useEffect(() => {
    document.documentElement.dataset.section = sectionOf(pathname)
  }, [pathname])

  // The loading screen (boot.ts): the home page takes it down when its world has drawn; any other page once it and its
  // fonts are in, and then the home world is built in the background, so the home page is there at once later.
  // Moving to another page takes it down in any case.
  const first = useRef(pathname)
  useEffect(() => {
    if (pathname !== first.current) return finishBoot()
    if (sectionOf(pathname) === 'home') return
    void document.fonts.ready.then(finishBoot)
    warmHomeWorld(reducedMotionNow())
  }, [pathname])

  return (
    <SceneLayer>
      <SkipLink />
      <TopBar onEmergency={() => setEmergency(true)} />
      <main id="main">
        <div key={pathname} className="page-enter">
          <Outlet />
        </div>
      </main>
      <TabBar />
      <EmergencyCard open={emergency} onClose={() => setEmergency(false)} />
      <RouteFocus />
      <Toaster />
      <Cursor />
    </SceneLayer>
  )
}
