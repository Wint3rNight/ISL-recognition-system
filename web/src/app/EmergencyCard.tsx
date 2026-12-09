import { useTranslation } from 'react-i18next'

import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { canSpeak, speak } from './speech'
import { useSettings } from './settingsStore'

// A full-screen red card to show someone in a hurry: "I am deaf. Please type or write it down..." It shows the message
// in both languages, the site's own first and large, since the person reading it may only read the other one. Either
// can be read aloud. It works offline and closes with Esc.
export function EmergencyCard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const language = useSettings((s) => s.language)
  const other = language === 'hi' ? 'en' : 'hi'
  const text = t('emergency.text')
  const otherText = i18n.getFixedT(other)('emergency.text')
  return (
    <Dialog open={open} onClose={onClose} label={t('emergency.title')} className="shown">
      <div>
        <p className="shown-text" lang={language}>
          {text}
        </p>
        <p className="shown-other" lang={other}>
          {otherText}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canSpeak() && (
          <>
            <Button variant="primary" onClick={() => speak(text, language)}>
              {t('emergency.readAloud')}
            </Button>
            <Button onClick={() => speak(otherText, other)}>{t('emergency.readOther')}</Button>
          </>
        )}
        <Button onClick={onClose}>{t('close')}</Button>
      </div>
    </Dialog>
  )
}
