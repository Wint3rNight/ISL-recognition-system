import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'

import '@fontsource-variable/anek-latin/standard.css'
import '@fontsource-variable/anek-devanagari'

import { Providers } from './app/providers'
import { router } from './app/router'
import './styles/base.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
)
