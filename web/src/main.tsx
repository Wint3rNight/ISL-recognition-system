import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'

import '@fontsource-variable/anek-latin/standard.css'
import '@fontsource-variable/anek-devanagari'

import { applySettings } from './app/applySettings'
import { Providers } from './app/providers'
import { router } from './app/router'
import { useSettings } from './app/settingsStore'
import './styles/base.css'

// The saved settings are read from localStorage when the store is created, so they can go onto <html> before the
// first frame: no flash of English or of the default text size, and no animation for someone who turned motion off.
applySettings(useSettings.getState())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
)
