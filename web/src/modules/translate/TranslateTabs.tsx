import { useTranslation } from 'react-i18next'

import { Tabs } from '../../ui/Tabs'

// Live signing or an uploaded video.
export function TranslateTabs() {
  const { t } = useTranslation()
  return (
    <div className="mt-4">
      <Tabs
        label={t('pages.translate')}
        items={[
          { to: '/translate', label: t('translate.liveTab') },
          { to: '/translate/upload', label: t('translate.uploadTab') },
        ]}
      />
    </div>
  )
}
