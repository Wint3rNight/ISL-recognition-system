import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { useReducedMotion } from '../../app/useReducedMotion'
import { ButtonLink } from '../../ui/Button'
import { PageTitle } from '../../ui/PageTitle'
import { HeroWorld } from './HeroWorld'
import { JourneyStops } from './JourneyStops'
import { STOPS } from './stops'
import { useTypedWord, type TypedWord } from './useTypedWord'

const WORDS = ['hello', 'thanks', 'night'] as const
type Word = (typeof WORDS)[number]
// what the headline's word is: one of its own, or what the visitor typed
type Shown = Word | 'typed'
const WORD_SECONDS = 3
const TYPED_FITS = 10 // letters: a typed word longer than "good night" gets smaller so it takes no more room

// The front page: the headline inside the clouds, the word in it changing every few seconds (not with reduced motion),
// or the visitor's own word if they type one (useTypedWord).
// The first scroll is the rise: the stage stays pinned while the camera climbs out of the clouds, the headline leaves
// and a line about the site arrives over the sea of clouds. Then the journey: each scroll moves sideways to the next
// section's stop while the camera circles the mountains.
export default function HomePage() {
  const { t } = useTranslation()
  const rise = useRef<HTMLElement>(null)
  const journey = useRef<HTMLElement>(null)
  const reduced = useReducedMotion()
  // the word showing and the one just before it (it's on its way out)
  const [[word, previous], setWords] = useState<[Shown, Shown | null]>(['hello', null])
  useEffect(() => {
    if (reduced || word === 'typed') return
    const timer = setTimeout(() => setWords(([now]) => (now === 'typed' ? [now, null] : [WORDS[(WORDS.indexOf(now) + 1) % WORDS.length], now])), WORD_SECONDS * 1000)
    return () => clearTimeout(timer)
  }, [reduced, word])

  // the visitor's word, kept after it goes so it can rise out like the others; the headline takes it back to the
  // word it had before
  const [typed, setTyped] = useState<TypedWord>({ text: '', typing: false })
  const headlineShowing = () => Number(rise.current?.style.getPropertyValue('--p') || 0) < 0.14
  useTypedWord(headlineShowing, (next) => {
    if (next) {
      setTyped(next)
      setWords(([now, before]) => (now === 'typed' ? [now, before] : ['typed', now]))
    } else {
      setTyped((last) => ({ ...last, typing: false }))
      setWords(([now, before]) => (now === 'typed' ? [before === 'typed' ? 'hello' : (before ?? 'hello'), 'typed'] : [now, before]))
    }
  })
  const state = (w: Shown) => (w === word ? 'on' : w === previous ? 'above' : 'below')
  const letters = Array.from(typed.text).length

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
                  <span key={w} data-state={state(w)}>
                    {t(`home.words.${w}`)}
                  </span>
                ))}
                <span className="hero-typed" data-state={state('typed')} style={{ '--fit': Math.min(1, TYPED_FITS / Math.max(1, letters)) } as CSSProperties}>
                  {typed.text}
                  {typed.typing && <span className="hero-caret" />}
                </span>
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
