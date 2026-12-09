import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { watchModelStatus, type ModelStatus as Status } from '../core/modelStatus'
import { useToast } from '../ui/toastStore'

// A dot in the top bar saying whether the translator works right now. Each state has its own shape as well as its own
// colour: a full green dot when the real model runs, a half-filled amber one in demo mode, a hollow red ring when it
// can't be reached, and a small grey pulse while checking. The words show next to it on wide screens. It's a button:
// pressing it (mouse, keyboard or touch) shows what the state means. The rest of the site works the same whatever it
// says.
export function ModelStatus() {
  const { t } = useTranslation()
  const show = useToast((s) => s.show)
  const [status, setStatus] = useState<Status>({ state: 'checking' })
  useEffect(() => watchModelStatus(setStatus), [])

  const label = t(`model.${status.state}`)
  const note = t(`model.${status.state}Note`, { version: status.version ?? '' })
  return (
    <button type="button" className="model-status" data-state={status.state} title={note} onClick={() => show(`${label}. ${note}`)}>
      <i className="status-dot" aria-hidden="true" />
      <span className="model-status-text">{label}</span>
    </button>
  )
}
