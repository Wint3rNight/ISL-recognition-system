import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router'

import { Dialog } from '../ui/Dialog'
import { SECTIONS, sectionOf } from './sections'

const MORE = SECTIONS.filter((section) => !section.phone)

// On phones the sections move to a bar at the bottom, where a thumb reaches them. It holds five tabs: the four main
// sections and "More", which opens a sheet with home, the other sections and settings.
export function TabBar() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const current = sectionOf(pathname)
  const inMore = current === 'home' || current === 'settings' || MORE.some((section) => section.key === current)
  const close = () => setOpen(false)

  return (
    <>
      <nav className="tabbar" aria-label={t('sectionsLabel')}>
        {SECTIONS.filter((section) => section.phone).map((section) => (
          <NavLink key={section.key} to={section.to}>
            <i className="dot" style={{ ['--c' as string]: section.color }} aria-hidden="true" />
            {t(`nav.${section.key}`)}
          </NavLink>
        ))}
        <button type="button" className={inMore ? 'is-current' : undefined} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <i className="dots" aria-hidden="true" />
          {t('nav.more')}
        </button>
      </nav>
      {/* Outside the bar, so the sheet doesn't inherit the bar's hidden state on wide screens. */}
      <Dialog open={open} onClose={close} label={t('nav.more')} className="more-sheet">
        <ul>
          <li>
            <NavLink to="/" end onClick={close}>
              <i className="dot" style={{ ['--c' as string]: '#FFFFFF' }} aria-hidden="true" />
              {t('nav.home')}
            </NavLink>
          </li>
          {MORE.map((section) => (
            <li key={section.key}>
              <NavLink to={section.to} onClick={close}>
                <i className="dot" style={{ ['--c' as string]: section.color }} aria-hidden="true" />
                {t(`nav.${section.key}`)}
              </NavLink>
            </li>
          ))}
          <li>
            <NavLink to="/settings" onClick={close}>
              <i className="dot" style={{ ['--c' as string]: 'var(--ink)' }} aria-hidden="true" />
              {t('nav.settings')}
            </NavLink>
          </li>
        </ul>
        <button type="button" className="btn more-close" onClick={close}>
          {t('close')}
        </button>
      </Dialog>
    </>
  )
}
