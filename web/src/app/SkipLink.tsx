import { useTranslation } from 'react-i18next'

// The first thing Tab reaches: jumps past the top bar to the page itself.
export function SkipLink() {
  const { t } = useTranslation()
  return (
    <a className="skip" href="#main">
      {t('skip')}
    </a>
  )
}
