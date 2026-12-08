import { Outlet } from 'react-router'

// The frame around every page. The top bar, tab bar and emergency card arrive with the design system.
export function Layout() {
  return (
    <main id="main">
      <Outlet />
    </main>
  )
}
