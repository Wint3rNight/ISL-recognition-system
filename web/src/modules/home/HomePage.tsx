import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { useScene, useSceneShape } from '../../app/sceneContext'
import { ButtonLink } from '../../ui/Button'
import { PageTitle } from '../../ui/PageTitle'

// The front page's opening screen: the headline, and the mist hand signing the word in it. The scroll story comes later.
export default function HomePage() {
  const { t } = useTranslation()
  const anchor = useRef<HTMLDivElement>(null)
  const scene = useScene()
  useSceneShape('hand:hero', anchor)
  return (
    <section className="inner hero-stage">
      <PageTitle />
      <div className="hero-copy">
        <h1 className="display max-w-[12ch]">
          {t('home.titleBefore')}
          <span className="text-accent">{t('home.word')}</span>
          {t('home.titleAfter')}
        </h1>
        <p className="lede mt-6 mb-8">{t('home.lede')}</p>
        <div className="flex flex-wrap gap-2">
          <ButtonLink variant="primary" to="/translate">
            {t('home.start')}
          </ButtonLink>
          <ButtonLink to="/talk/quick">{t('home.quick')}</ButtonLink>
        </div>
      </div>
      {/* a click scatters the hand, which then gathers itself again */}
      <div ref={anchor} className="hero-anchor" aria-hidden="true" onClick={() => scene?.burst()} />
    </section>
  )
}
