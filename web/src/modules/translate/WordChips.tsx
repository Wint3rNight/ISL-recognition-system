import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '../../ui/Button'
import { clock, type WordList } from './words'

// The words as chips. A chip with a dashed outline is a guess the model wasn't sure of. Pressing a chip opens its
// alternatives: pick the sign that was meant, or remove the word. With `onSeek`, each chip also shows when it was
// signed and can jump the video there.
export function WordChips({ list, onSeek }: { list: WordList; onSeek?: (ms: number) => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<number | null>(null)
  const chosen = list.words.find((w) => w.id === open)

  return (
    <>
      <div className="words" aria-live="polite">
        {list.words.length === 0 && <p className="m-0 text-[var(--panel-soft)]">{t('translate.noWords')}</p>}
        {list.words.map((w) => (
          <button key={w.id} type="button" className={w.sure ? 'chip word-chip' : 'chip word-chip is-unsure'} aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>
            {onSeek && <span className="word-time">{clock(w.start_ms)}</span>}
            {w.label}
            {!w.sure && <span className="sr-only"> {t('translate.guess')}</span>}
          </button>
        ))}
      </div>
      {chosen && (
        <div className="alternatives">
          {chosen.alternatives.length > 0 && <p className="m-0">{t('translate.meant')}</p>}
          <div className="row">
            {chosen.alternatives.map((a) => (
              <Button key={a.sign_id ?? a.label} onClick={() => (list.replace(chosen.id, a), setOpen(null))}>
                {a.label}
              </Button>
            ))}
            {onSeek && <Button onClick={() => onSeek(chosen.start_ms)}>{t('upload.play')}</Button>}
            <Button onClick={() => (list.remove(chosen.id), setOpen(null))}>{t('translate.remove')}</Button>
          </div>
        </div>
      )}
    </>
  )
}
