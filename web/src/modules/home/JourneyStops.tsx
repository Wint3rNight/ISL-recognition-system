import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'

import { useReducedMotion } from '../../app/useReducedMotion'
import { ButtonLink } from '../../ui/Button'
import { STOPS } from './stops'

// The sideways journey's stops, one per section: a glass card with what the section does, and for the sections that
// exist a small live preview of them. The track holding them is moved sideways by --s (the stop shown, as a number
// with the fraction of the way to the next, set by HeroWorld from the scroll), so the stops and the camera move as one.


type Key = (typeof STOPS)[number]['key']

// Moving focus into a stop that's off to the side scrolls the page to it, so a keyboard user always sees where they are.
function scrollToStop(section: HTMLElement | null, index: number) {
  if (!section || section.dataset.stacked === 'true') return
  const span = section.offsetHeight - innerHeight
  window.scrollTo({ top: section.offsetTop + (span * index) / (STOPS.length - 1), behavior: 'instant' })
}

export function JourneyStops({ ref }: { ref: RefObject<HTMLElement | null> }) {
  const { t } = useTranslation()
  // with reduced motion the stops stack down the page instead of sliding sideways
  const stacked = useReducedMotion()
  return (
    <section ref={ref} className="journey" data-stacked={stacked} style={{ ['--stops' as string]: STOPS.length }} aria-label={t('home.reveal')}>
      <div className="journey-stage">
        <div className="journey-track">
          {STOPS.map((stop, i) => (
            <article
              key={stop.key}
              className="stop"
              style={{ ['--i' as string]: i, ['--tint' as string]: `var(--c-${stop.key})` }}
              aria-labelledby={`stop-${stop.key}`}
              onFocus={() => scrollToStop(ref.current, i)}
            >
              <div className="panel stop-card">
                <p className="stop-kicker">
                  {String(i + 1).padStart(2, '0')} · {t(`nav.${stop.key}`)}
                </p>
                <h2 id={`stop-${stop.key}`} className="stop-title">
                  {t(`journey.${stop.key}.title`)}
                </h2>
                <p className="stop-line">{t(`journey.${stop.key}.line`)}</p>
                <ul className="stop-proof">
                  {(t(`journey.${stop.key}.proof`, { returnObjects: true }) as string[]).map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                {stop.to ? (
                  <ButtonLink variant="primary" to={stop.to}>
                    {t(`journey.${stop.key}.cta`)}
                  </ButtonLink>
                ) : (
                  <p className="stop-soon">{t('journey.soon')}</p>
                )}
              </div>
              {stop.preview && <Preview kind={stop.key} />}
            </article>
          ))}
        </div>
        <ol className="journey-dots" aria-hidden="true">
          {STOPS.map((stop, i) => (
            <li key={stop.key} style={{ ['--i' as string]: i }} />
          ))}
        </ol>
      </div>
    </section>
  )
}

// A small working picture of the section, for the eyes only (the card says the same in words). Its animation loops;
// with reduced motion it shows the finished picture.
function Preview({ kind }: { kind: Key }) {
  const { t } = useTranslation()
  const list = (key: string) => t(`journey.preview.${key}`, { returnObjects: true }) as unknown[]
  if (kind === 'translate') {
    const words = list('words') as string[]
    return (
      <div className="stop-preview pv-translate" aria-hidden="true">
        <div className="pv-camera">
          <span className="pv-live">{t('journey.preview.live')}</span>
        </div>
        <div className="pv-chips">
          {words.map((word, i) => (
            <span key={word} style={{ ['--n' as string]: i }}>
              {word}
            </span>
          ))}
        </div>
        <p className="pv-sentence">{t('journey.preview.sentence')}</p>
      </div>
    )
  }
  if (kind === 'talk') {
    return (
      <div className="stop-preview pv-talk" aria-hidden="true">
        {(list('phrases') as [string, string][]).map(([english, hindi], i) => (
          <div key={english} className="pv-phrase" style={{ ['--n' as string]: i }}>
            <span>{english}</span>
            <span lang="hi">{hindi}</span>
          </div>
        ))}
      </div>
    )
  }
  if (kind === 'dictionary') {
    return (
      <div className="stop-preview pv-dictionary" aria-hidden="true">
        <div className="pv-search">
          <span className="pv-typed">{t('journey.preview.search')}</span>
        </div>
        {(list('results') as [string, string][]).map(([name, topic], i) => (
          <div key={name} className="pv-result" style={{ ['--n' as string]: i }}>
            <span>{name}</span>
            <span>{topic}</span>
          </div>
        ))}
      </div>
    )
  }
  const steps = list('steps') as string[]
  return (
    <div className="stop-preview pv-how" aria-hidden="true">
      {steps.map((step, i) => (
        <span key={step} style={{ ['--n' as string]: i }}>
          {step}
        </span>
      ))}
    </div>
  )
}
