import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useParams } from 'react-router'

import { useSceneShape } from '../../app/sceneContext'
import { canSpeak, speak } from '../../app/speech'
import { ApiError } from '../../core/api'
import { Button, ButtonLink } from '../../ui/Button'
import { PageTitle } from '../../ui/PageTitle'
import { useSign } from './api'
import { namesOf } from './names'

// One sign: its name in both languages, its category, whether a signer has checked it, and related signs. The stage on
// the left will hold a signer's video; until that exists it shows the particle hand at rest, labelled as a placeholder,
// because showing some other sign's movement here would teach the wrong thing.
export default function SignPage() {
  const { slug = '' } = useParams()
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const location = useLocation()
  // The dictionary's search and filter this page was opened from, so "All signs" goes back to the same list.
  const backSearch = (location.state as { back?: string } | null)?.back ?? ''
  const sign = useSign(slug)
  const anchor = useRef<HTMLDivElement>(null)
  useSceneShape('hand:rest', anchor)

  let content
  let title = t('pages.dictionary')
  if (sign.data) {
    const { main, alt } = namesOf(sign.data, language)
    const category = sign.data.category
    // Placeholder data (from the dictionary's list) only has the names; the rest waits for the real answer.
    const full = !sign.isPlaceholderData
    title = main.text
    content = (
      <>
        <h1 className="word" lang={main.lang} style={{ ['--len' as string]: main.text.length }}>
          {main.text}
        </h1>
        {alt && (
          <p className="word-alt" lang={alt.lang}>
            {alt.text}
          </p>
        )}
        {full && (
          <>
            <dl className="facts">
              {category && (
                <div>
                  <dt>{t('dictionary.category')}</dt>
                  <dd>
                    <Link to={`/dictionary?category=${category.slug}`}>{namesOf(category, language).main.text}</Link>
                  </dd>
                </div>
              )}
              <div>
                <dt>{t('dictionary.checked')}</dt>
                <dd>{sign.data.verification === 'verified' ? t('dictionary.checkedYes') : t('dictionary.checkedNo')}</dd>
              </div>
            </dl>
            {canSpeak() && (
              <div className="row">
                <Button onClick={() => speak(main.text, main.lang)}>{t('dictionary.hear')}</Button>
              </div>
            )}
            {sign.data.notes && (
              <>
                <h2 className="panel-heading">{t('dictionary.notes')}</h2>
                <p>{sign.data.notes}</p>
              </>
            )}
            {sign.data.related.length > 0 && (
              <>
                <h2 className="panel-heading">{t('dictionary.related')}</h2>
                <div className="row">
                  {sign.data.related.map((related) => {
                    const name = namesOf(related, language).main
                    return (
                      <ButtonLink key={related.slug} to={`/dictionary/${related.slug}`} state={{ back: backSearch }} lang={name.lang}>
                        {name.text}
                      </ButtonLink>
                    )
                  })}
                </div>
              </>
            )}
          </>
        )}
      </>
    )
  } else if (sign.isError) {
    const missing = sign.error instanceof ApiError && sign.error.status === 404
    if (missing) title = t('pages.notFoundTitle')
    content = (
      <>
        <h1 className="section-title">{missing ? t('dictionary.notFound', { slug }) : t('dictionary.signError')}</h1>
        <div className="row mt-6">
          {missing ? (
            <ButtonLink variant="primary" to="/dictionary">
              {t('dictionary.allSigns')}
            </ButtonLink>
          ) : (
            <Button variant="primary" onClick={() => void sign.refetch()}>
              {t('dictionary.retry')}
            </Button>
          )}
        </div>
      </>
    )
  } else {
    // Opened straight from a link, before anything is cached: a still bar where the name will be.
    content = (
      <h1 className="word" aria-busy="true">
        <span className="skeleton block h-[0.95em] min-h-0 w-[60%]" />
        <span className="sr-only">{t('dictionary.loadingMore')}</span>
      </h1>
    )
  }

  return (
    <div className="inner">
      <PageTitle title={title} />
      <div className="entry">
        <div>
          <div ref={anchor} className="stage-frame sign-stage" role="img" aria-label={t('dictionary.stage')} />
          <p className="note">{t('dictionary.videoSoon')}</p>
        </div>
        <article className="panel sheet">
          <Link className="back-link" to={`/dictionary${backSearch}`}>
            <span aria-hidden="true">←</span> {t('dictionary.allSigns')}
          </Link>
          {content}
        </article>
      </div>
    </div>
  )
}
