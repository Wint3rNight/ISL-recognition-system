import { type CSSProperties, useRef } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { SECTIONS } from '../../app/sections'
import { ButtonLink } from '../../ui/Button'
import { PageTitle } from '../../ui/PageTitle'
import { HeadlineWord } from './HeadlineWord'
import { HeroWorld } from './HeroWorld'
import { JourneyStops } from './JourneyStops'
import { STOPS } from './stops'

// The front page: the headline inside the clouds, the word in it changing every few seconds (HeadlineWord, where the
// visitor can also put in their own).
// The first scroll is the rise: the stage stays pinned while the camera climbs out of the clouds, the headline leaves
// and a line about the site arrives over the sea of clouds. Then the journey: each scroll moves sideways to the next
// section's stop, through three places joined by two cloud-wall cuts. Then the finale: one long climb away from
// Everest, out to the whole Earth at night, where a last line arrives and the seven sections ring the Earth (they stand
// in for the bar at the top there, which steps aside, all but its emergency card).
export default function HomePage() {
  const { t } = useTranslation()
  const rise = useRef<HTMLElement>(null)
  const journey = useRef<HTMLElement>(null)
  const finale = useRef<HTMLElement>(null)

  return (
    <>
      <HeroWorld rise={rise} journey={journey} finale={finale} stops={STOPS.length} />
      <section ref={rise} className="hero-rise">
        <div className="inner hero-stage">
          <PageTitle />
          <div className="hero-copy">
            <h1 className="display max-w-[12ch]">
              {t('home.titleBefore')}
              <HeadlineWord />
              <br />
              {t('home.titleAfter')}
            </h1>
            <p className="lede mt-6 mb-8">{t('home.lede')}</p>
            <div className="flex flex-wrap gap-2">
              <ButtonLink variant="primary" to="/translate">
                {t('home.start')}
              </ButtonLink>
              <ButtonLink to="/dictionary">{t('home.browse')}</ButtonLink>
            </div>
            <p className="hero-cue mt-10" aria-hidden="true">
              {t('home.scroll')}
            </p>
          </div>
          <div className="hero-reveal">
            <p className="hero-reveal-title">{t('home.reveal')}</p>
          </div>
        </div>
      </section>
      <JourneyStops ref={journey} />
      <section ref={finale} className="finale" aria-labelledby="finale-title">
        <div className="finale-stage">
          <div className="inner finale-copy">
            <h2 id="finale-title" className="finale-title">
              {t('home.finaleTitle')}
            </h2>
          </div>
          <nav className="inner finale-ring" aria-label={t('sectionsLabel')}>
            <ul>
              {SECTIONS.map((section, i) => (
                <li key={section.key} style={{ '--i': i, '--a': `${-90 + (360 / SECTIONS.length) * i}deg`, '--c': section.color } as CSSProperties}>
                  <Link to={section.to} className="ring-link">
                    <i className="dot" aria-hidden="true" />
                    {t(`nav.${section.key}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>
      <p className="inner hero-credits">
        <Trans
          i18nKey="home.credits"
          components={{
            terrain: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer" />,
            nasa: <a href="https://svs.gsfc.nasa.gov/30028/" target="_blank" rel="noreferrer" />,
          }}
        />
      </p>
    </>
  )
}
