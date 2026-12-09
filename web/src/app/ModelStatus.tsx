import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { watchModelStatus, type ModelStatus as Status } from '../core/modelStatus'

// A dot in the top bar saying whether the translator works right now: green when the real model runs, amber in demo
// mode, a hollow red ring when it can't be reached. The words show on wide screens; elsewhere they're in the tooltip
// and read out by screen readers. The rest of the site works the same whatever it says.
export function ModelStatus() {
  const { t } = useTranslation()
  const [status, setStatus] = useState<Status>({ state: 'checking' })
  useEffect(() => watchModelStatus(setStatus), [])

  return (
    <span className="model-status" data-state={status.state} title={t(`model.${status.state}Note`, { version: status.version ?? '' })} role="status">
      <i className="status-dot" aria-hidden="true" />
      <span className="model-status-text">{t(`model.${status.state}`)}</span>
    </span>
  )
}
