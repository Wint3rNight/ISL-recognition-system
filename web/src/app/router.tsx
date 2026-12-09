import { createBrowserRouter } from 'react-router'

import { Layout } from './Layout'

// Each page is its own chunk, loaded when someone first opens it.
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default })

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
