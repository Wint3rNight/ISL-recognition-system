import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { useReducedMotion } from '../../app/useReducedMotion'

const WORDS = ['hello', 'thanks', 'night'] as const
type Word = (typeof WORDS)[number]
// the word in the headline: one of its own, or the visitor's
type Shown = Word | 'own'
const WORD_SECONDS = 3
const HOLD_SECONDS = 9 // the visitor's word stays this long once they've finished it
const MAX_LETTERS = 16
const FITS = 10 // letters: a longer word of the visitor's gets smaller, so it takes no more room than "good night"

const fit = (text: string) => ({ '--fit': Math.min(1, FITS / Math.max(1, Array.from(text).length)) }) as CSSProperties

// The word in the home page's headline, changing every few seconds (not with reduced motion). A hidden thing: click or
// tap it and it turns into a text field, so the visitor can put their own word in ("Say pizza to anyone."). Enter or
// clicking away keeps it for a while; Escape gives the headline its word back. Being a real text field, it gets the
// keys before keyboard extensions and screen readers do, and phones show their keyboard for it. The text cursor over
// the word is the only clue.
// Screen readers get one steady word; the changing words are for the eyes.
export function HeadlineWord() {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  // the word showing and the one just before it (it's on its way out)
  const [[word, previous], setWords] = useState<[Shown, Shown | null]>(['hello', null])
  const [own, setOwn] = useState('')
  const [editing, setEditing] = useState(false)
  const cancelled = useRef(false)

  // the visitor's word goes, and the word that was there before it comes back
  const giveBack = () => setWords(([now, before]) => (now === 'own' ? [before && before !== 'own' ? before : 'hello', 'own'] : [now, before]))

  // the headline's own words take turns; the visitor's word waits until they're done, then stays a while
  useEffect(() => {
    if (word === 'own') {
      if (editing) return
      const timer = setTimeout(giveBack, HOLD_SECONDS * 1000)
      return () => clearTimeout(timer)
    }
    if (reduced) return
    const timer = setTimeout(() => setWords(([now]) => (now === 'own' ? [now, null] : [WORDS[(WORDS.indexOf(now) + 1) % WORDS.length], now])), WORD_SECONDS * 1000)
    return () => clearTimeout(timer)
  }, [reduced, word, editing])

  const edit = () => {
    if (editing) return
    if (word !== 'own') setOwn('')
    cancelled.current = false
    setEditing(true)
    setWords(([now, before]) => (now === 'own' ? [now, before] : ['own', now]))
  }
  const finish = () => {
    setEditing(false)
    const text = own.trim()
    setOwn(text)
    if (cancelled.current || !text) giveBack()
  }
  const state = (w: Shown) => (w === word ? 'on' : w === previous ? 'above' : 'below')

  return (
    <>
      <span className="sr-only">{t('home.words.hello')}</span>
      <span className="hero-words text-accent" data-cursor="text" onClick={edit}>
        {WORDS.map((w) => (
          <span key={w} data-state={state(w)} aria-hidden="true">
            {t(`home.words.${w}`)}
          </span>
        ))}
        <span className="hero-own" data-state={state('own')} aria-hidden="true" style={fit(own)}>
          <span>{editing ? '' : own}</span>
        </span>
        {editing && (
          <input
            className="hero-input"
            value={own}
            onChange={(e) => setOwn(Array.from(e.target.value).slice(0, MAX_LETTERS).join(''))}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== 'Escape') return
              cancelled.current = e.key === 'Escape'
              e.currentTarget.blur()
            }}
            onBlur={finish}
            // clicking their word again selects it: typing replaces it, the arrow keys still edit it
            onFocus={(e) => e.currentTarget.select()}
            aria-label={t('home.ownWord')}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            style={fit(own)}
          />
        )}
      </span>
    </>
  )
}
