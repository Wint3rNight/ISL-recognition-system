import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import { useSettings } from '../app/settingsStore'
import en from './en.json'
import hi from './hi.json'

// The site's own words in English and Hindi. Sign names and phrases come from the API in both languages. It starts in
// the saved language, so the first frame is already in it.
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, hi: { translation: hi } },
  lng: useSettings.getState().language,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export default i18n
