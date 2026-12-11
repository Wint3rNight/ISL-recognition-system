import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink } from 'react-router'

import { ModelStatus } from './ModelStatus'
import { SECTIONS } from './sections'

// The bar at the top of every page: the name, the seven sections, the translator's status, settings and the emergency
// card. Its glass comes in with the scroll (clear and flush at the very top, a floating rounded box by GLASS_AT pixels;
// the styles do the shape), so the text under it stays readable and it never snaps.
const GLASS_AT = 120

export function TopBar({ onEmergency }: { onEmergency: () => void }) {
  const { t } = useTranslation()
  const bar = useRef<HTMLElement>(null)

  useEffect(() => {
    const onScroll = () => {
      bar.current?.style.setProperty('--glass', Math.min(1, window.scrollY / GLASS_AT).toFixed(3))
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header ref={bar} className="top">
      <Link className="brand" to="/" aria-label={t('brandHome')}>
        <span className="brand-latin">Ishaara</span>
        <span className="brand-hi" lang="hi" aria-hidden="true">
          इशारा
        </span>
      </Link>
      <nav className="nav" aria-label={t('sectionsLabel')}>
        {SECTIONS.map((section) => (
          <NavLink key={section.key} to={section.to} className="nav-link">
            <i className="dot" style={{ ['--c' as string]: section.color }} aria-hidden="true" />
            {t(`nav.${section.key}`)}
          </NavLink>
        ))}
      </nav>
      <div className="top-actions flex items-center gap-2">
        <ModelStatus />
        <NavLink to="/settings" className="icon-btn" aria-label={t('nav.settings')} title={t('nav.settings')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
            <circle cx="15" cy="7" r="2" />
            <circle cx="9" cy="12" r="2" />
            <circle cx="17" cy="17" r="2" />
          </svg>
        </NavLink>
        <button type="button" className="alert-btn" onClick={onEmergency}>
          {t('emergency.short')}
          <span className="wide"> {t('emergency.wide')}</span>
        </button>
      </div>
    </header>
  )
}
