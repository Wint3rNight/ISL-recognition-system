import { useTranslation } from 'react-i18next'

import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { canSpeak, speak } from './speech'
import { useSettings } from './settingsStore'

// A full-screen red card to show someone in a hurry: "I am deaf. Please type or write it down..." It works offline,
// can be read aloud, and closes with Esc.
export function EmergencyCard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const language = useSettings((s) => s.language)
  const text = t('emergency.text')
  return (
    <Dialog open={open} onClose={onClose} label={t('emergency.title')} className="shown">
      <p className="shown-text">{text}</p>
      <div className="flex flex-wrap gap-2">
        {canSpeak() && (
          <Button variant="primary" onClick={() => speak(text, language)}>
            {t('emergency.readAloud')}
          </Button>
        )}
        <Button onClick={onClose}>{t('close')}</Button>
      </div>
    </Dialog>
  )
}
