import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { useSceneShape } from '../../app/sceneContext'
import { Button } from '../../ui/Button'
import { PageTitle } from '../../ui/PageTitle'
import { Panel } from '../../ui/Panel'
import { useCategories, useSigns } from './api'
import { namesOf } from './names'
import { SignCard } from './SignCard'

const SKELETONS = 12

// Every sign, searchable and filtered by category. The search and the category live in the URL (?q=dog&category=animals),
// so a search can be shared, reloaded, and stepped through with the back button.
export default function DictionaryPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const category = params.get('category') ?? ''

  // Changes one part of the URL in place: typing and filtering don't pile up history entries.
  const setParam = useCallback(
    (key: string, value: string) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          if (value) next.set(key, value)
          else next.delete(key)
          return next
        },
        { replace: true },
      ),
    [setParams],
  )

  // What's typed in the box. It reaches the URL, and so the search, 250 ms after the last key press. When the URL
  // changes some other way (back, forward, a link), the box follows it.
  const [text, setText] = useState(q)
  const [seenQ, setSeenQ] = useState(q)
  if (q !== seenQ) {
    setSeenQ(q)
    if (q !== text.trim()) setText(q)
  }
  useEffect(() => {
    const next = text.trim()
    if (next === q) return
    const timer = setTimeout(() => setParam('q', next), 250)
    return () => clearTimeout(timer)
  }, [text, q, setParam])

  const input = useRef<HTMLInputElement>(null)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    setParam('q', text.trim())
  }
  const clear = () => {
    setText('')
    setParam('q', '')
    input.current?.focus()
  }

  const signs = useSigns({ search: q, category })
  const categories = useCategories()
  // "Try again" asks for both: the category filters failed along with the signs when the server was down.
  const retry = () => {
    void signs.refetch()
    if (categories.isError) void categories.refetch()
  }
  const anchor = useRef<HTMLDivElement>(null)
  useSceneShape('orb:2', anchor)

  const list = signs.data?.pages.flatMap((page) => page.results) ?? []
  const count = signs.data?.pages[0]?.count ?? 0
  const categoryName = new Map(categories.data?.map((c) => [c.slug, namesOf(c, language).main.text]))
  const back = params.toString() ? `?${params.toString()}` : ''

  // "Show more" moves focus to the first sign it added, so a keyboard user carries on from there.
  const grid = useRef<HTMLUListElement>(null)
  const focusFrom = useRef<number | null>(null)
  const showMore = () => {
    if (signs.isFetchingNextPage) return
    focusFrom.current = list.length
    void signs.fetchNextPage()
  }
  useEffect(() => {
    const from = focusFrom.current
    if (from === null || list.length <= from) return
    focusFrom.current = null
    grid.current?.querySelectorAll('a')[from]?.focus()
  }, [list.length])

  // The line above the grid, read out by screen readers when it changes. It waits for real results, so typing
  // doesn't announce the previous search's count.
  let status = t('dictionary.loadingMore')
  if (signs.isError) status = ''
  else if (signs.data && !signs.isPlaceholderData) {
    status = q ? t('dictionary.matching', { count, q }) : t('dictionary.count', { count })
  }

  let results
  if (signs.isPending) {
    results = (
      <ul className="sign-grid" aria-busy="true">
        {Array.from({ length: SKELETONS }, (_, i) => (
          <li key={i} className="skeleton" />
        ))}
      </ul>
    )
  } else if (signs.isError) {
    results = (
      <div className="state">
        <p>{t('dictionary.error')}</p>
        <Button variant="primary" onClick={retry}>
          {t('dictionary.retry')}
        </Button>
      </div>
    )
  } else if (count === 0) {
    results = (
      <div className="state">
        <p>{q ? t('dictionary.empty', { q }) : t('dictionary.emptyCategory')}</p>
        {q && <Button onClick={clear}>{t('dictionary.clear')}</Button>}
      </div>
    )
  } else {
    results = (
      <>
        <ul ref={grid} className="sign-grid" aria-busy={signs.isPlaceholderData}>
          {list.map((sign) => (
            <li key={sign.slug}>
              <SignCard sign={sign} categoryName={sign.category ? categoryName.get(sign.category) : undefined} language={language} back={back} />
            </li>
          ))}
        </ul>
        {(signs.hasNextPage || signs.isFetchNextPageError) && (
          <div className="more-row">
            {/* aria-disabled rather than disabled, so the button keeps focus while the next page loads */}
            <Button onClick={showMore} aria-disabled={signs.isFetchingNextPage}>
              {signs.isFetchingNextPage ? t('dictionary.loadingMore') : signs.isFetchNextPageError ? t('dictionary.retry') : t('dictionary.more')}
            </Button>
            <p>{signs.isFetchNextPageError ? t('dictionary.moreError') : t('dictionary.showing', { shown: list.length, count })}</p>
          </div>
        )}
      </>
    )
  }

  return (
    <div className="inner">
      <PageTitle title={t('pages.dictionary')} />
      <div className="page-head">
        <div>
          <h1 className="section-title">{t('pages.dictionary')}</h1>
          <p className="lede">{t('dictionary.lede')}</p>
        </div>
        <div ref={anchor} className="page-head-anchor" aria-hidden="true" />
      </div>

      <form role="search" className="search" onSubmit={submit}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <label htmlFor="dictionary-search" className="sr-only">
          {t('dictionary.searchLabel')}
        </label>
        <input
          ref={input}
          id="dictionary-search"
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t('dictionary.searchPlaceholder')}
          autoComplete="off"
          enterKeyHint="search"
        />
        {text && (
          <button type="button" className="search-clear" onClick={clear} aria-label={t('dictionary.clear')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </form>

      {categories.data && (
        <div className="filters" role="group" aria-label={t('dictionary.categoriesLabel')}>
          <button type="button" className="filter" aria-pressed={!category} onClick={() => setParam('category', '')}>
            {t('dictionary.all')}
          </button>
          {categories.data.map((c) => (
            <button key={c.slug} type="button" className="filter" aria-pressed={category === c.slug} onClick={() => setParam('category', c.slug)}>
              {namesOf(c, language).main.text}
              <span className="filter-count">{c.sign_count}</span>
            </button>
          ))}
        </div>
      )}

      <Panel className="results">
        <p className="result-line" role="status">
          {status}
        </p>
        {results}
      </Panel>
    </div>
  )
}
