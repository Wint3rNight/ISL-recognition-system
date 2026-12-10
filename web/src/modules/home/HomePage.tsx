import { useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { useReducedMotion } from '../../app/useReducedMotion'
import { ButtonLink } from '../../ui/Button'
import { PageTitle } from '../../ui/PageTitle'
import { HeroWorld } from './HeroWorld'
import { JourneyStops } from './JourneyStops'
import { STOPS } from './stops'

const WORDS = ['hello', 'thanks', 'night'] as const
type Word = (typeof WORDS)[number]
const WORD_SECONDS = 3

// The front page: the headline inside the clouds, the word in it changing every few seconds (not with reduced motion).
// The first scroll is the rise: the stage stays pinned while the camera climbs out of the clouds, the headline leaves
// and a line about the site arrives over the sea of clouds. Then the journey: each scroll moves sideways to the next
// section's stop while the camera circles the mountains.
export default function HomePage() {
  const { t } = useTranslation()
  const rise = useRef<HTMLElement>(null)
  const journey = useRef<HTMLElement>(null)
  const reduced = useReducedMotion()
  // the word showing and the one just before it (it's on its way out)
  const [[word, previous], setWords] = useState<[Word, Word | null]>(['hello', null])
  useEffect(() => {
    if (reduced) return
    const timer = setInterval(() => setWords(([now]) => [WORDS[(WORDS.indexOf(now) + 1) % WORDS.length], now]), WORD_SECONDS * 1000)
    return () => clearInterval(timer)
  }, [reduced])

  return (
    <>
      <HeroWorld rise={rise} journey={journey} stops={STOPS.length} />
      <section ref={rise} className="hero-rise">
        <div className="inner hero-stage">
          <PageTitle />
          <div className="hero-copy">
            <h1 className="display max-w-[12ch]">
              {t('home.titleBefore')}
              {/* screen readers get one steady word; the swapping words are for the eyes */}
              <span className="sr-only">{t('home.words.hello')}</span>
              <span className="hero-words text-accent" aria-hidden="true">
                {WORDS.map((w) => (
                  <span key={w} data-state={w === word ? 'on' : w === previous ? 'above' : 'below'}>
                    {t(`home.words.${w}`)}
                  </span>
                ))}
              </span>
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
      <p className="inner hero-credits">
        <Trans i18nKey="home.credits" components={{ terrain: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer" /> }} />
      </p>
    </>
  )
}
