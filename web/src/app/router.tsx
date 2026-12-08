import { createBrowserRouter } from 'react-router'

import { Layout } from './Layout'

// Each page is its own chunk, loaded when someone first opens it.
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default })

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', lazy: page(() => import('../modules/home/HomePage')) },
      { path: '/talk', lazy: page(() => import('../modules/talk/TalkPage')) },
      { path: '/talk/quick', lazy: page(() => import('../modules/talk/QuickBoardPage')) },
      { path: '/learn', lazy: page(() => import('../modules/learn/DictionaryPage')) },
      { path: '/learn/sign/:slug', lazy: page(() => import('../modules/learn/SignPage')) },
      { path: '/play', lazy: page(() => import('../modules/play/PlayPage')) },
      { path: '/community', lazy: page(() => import('../modules/community/CommunityPage')) },
      { path: '/settings', lazy: page(() => import('../modules/settings/SettingsPage')) },
      { path: '*', lazy: page(() => import('./NotFoundPage')) },
    ],
  },
])
