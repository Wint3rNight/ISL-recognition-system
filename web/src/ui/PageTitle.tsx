import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

// Sets the page's title, as the browser tab, history, bookmarks and screen readers show it: "Dictionary · Ishaara",
// or just "Ishaara" without a title.
export function PageTitle({ title }: { title?: string }) {
  const { t } = useTranslation()
  const text = title ? `${title} · ${t('brand')}` : t('brand')
  useEffect(() => {
    document.title = text
  }, [text])
  return null
}
