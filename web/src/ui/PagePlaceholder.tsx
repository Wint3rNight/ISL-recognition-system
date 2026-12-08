import { useTranslation } from 'react-i18next'

// A page that exists in the router but hasn't been built yet: its heading and one line saying so.
export function PagePlaceholder({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation()
  return (
    <section>
      <h1 tabIndex={-1}>{t(titleKey)}</h1>
      <p>{t('soon')}</p>
    </section>
  )
}
