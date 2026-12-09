import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { useSceneShape } from '../app/sceneContext'
import type { ShapeKey } from '../scene'
import { PageTitle } from './PageTitle'
import { Panel } from './Panel'

// A page that exists but hasn't been built yet: its heading, one line saying so, and the section's shape beside it.
// `tabTitleKey` is the browser tab's title when it should differ from the heading.
export function PagePlaceholder({ titleKey, tabTitleKey = titleKey, shape = null }: { titleKey: string; tabTitleKey?: string; shape?: ShapeKey | null }) {
  const { t } = useTranslation()
  const anchor = useRef<HTMLDivElement>(null)
  useSceneShape(shape, anchor)
  return (
    <div className="inner">
      <PageTitle title={t(tabTitleKey)} />
      <h1 className="section-title">{t(titleKey)}</h1>
      <div className="soon-wrap mt-8">
        <Panel className="p-8">
          <p className="m-0">{t('soon')}</p>
        </Panel>
        {shape && <div ref={anchor} className="soon-anchor" aria-hidden="true" />}
      </div>
    </div>
  )
}
