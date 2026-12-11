import { createBrowserRouter, type To } from 'react-router'

import { Layout } from './Layout'
import { reducedMotionNow } from './useReducedMotion'

// Each page is its own chunk, loaded when someone first opens it.
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default })

// Which way the next page change goes, for the styles (base.css, "moving between pages"): onto the home page the
// sheet slides down off it, anywhere else the new page slides up. Set on <html> as data-nav-to, with data-sliding
// while it lasts. The back and forward buttons are told here too (this listens before the router does, so it's set by
// the time the change is drawn).
let slid = 0
const aim = (pathname: string) => {
  const root = document.documentElement
  root.dataset.navTo = pathname === '/' ? 'home' : 'page'
  root.dataset.sliding = ''
  window.clearTimeout(slid)
  slid = window.setTimeout(() => delete root.dataset.sliding, 1200)
}
addEventListener('popstate', () => aim(location.pathname))

export const router = createBrowserRouter([
  {
    element: <Layout />,
    // Shown for the moment before the first page's chunk arrives: the empty sky, nothing that jumps.
    HydrateFallback: () => null,
    children: [
      { path: '/', lazy: page(() => import('../modules/home/HomePage')) },
      { path: '/translate', lazy: page(() => import('../modules/translate/TranslatePage')) },
      { path: '/translate/upload', lazy: page(() => import('../modules/translate/UploadPage')) },
      { path: '/talk', lazy: page(() => import('../modules/talk/TalkPage')) },
      { path: '/talk/quick', lazy: page(() => import('../modules/talk/QuickBoardPage')) },
      { path: '/dictionary', lazy: page(() => import('../modules/dictionary/DictionaryPage')) },
      { path: '/dictionary/:slug', lazy: page(() => import('../modules/dictionary/SignPage')) },
      { path: '/learn', lazy: page(() => import('../modules/learn/LearnPage')) },
      { path: '/play', lazy: page(() => import('../modules/play/PlayPage')) },
      { path: '/community', lazy: page(() => import('../modules/community/CommunityPage')) },
      { path: '/how-it-works', lazy: page(() => import('../modules/how/HowItWorksPage')) },
      { path: '/settings', lazy: page(() => import('../modules/settings/SettingsPage')) },
      { path: '*', lazy: page(() => import('./NotFoundPage')) },
    ],
  },
])

// Moving to another page slides the new one in like a sheet (the browser's view transitions). Every link and
// navigate() in the site goes through router.navigate, so it's switched on here once rather than on each link: only
// when the page itself changes (not for a search or filter changing the address), and not with reduced motion.
const navigate = router.navigate.bind(router)
router.navigate = ((to: To | number | null, options?: Parameters<typeof navigate>[1]) => {
  if (typeof to === 'number') return navigate(to)
  const path = typeof to === 'string' ? to : to?.pathname
  const target = path ? new URL(path, location.href).pathname : location.pathname
  const moving = target !== location.pathname
  if (moving) aim(target)
  return navigate(to, { ...options, viewTransition: options?.viewTransition ?? (moving && !reducedMotionNow()) })
}) as typeof router.navigate
