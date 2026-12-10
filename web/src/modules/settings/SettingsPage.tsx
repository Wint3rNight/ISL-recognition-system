import { useTranslation } from 'react-i18next'

import { useSettings } from '../../app/settingsStore'
import type { Settings } from '../../core/settings'
import { Panel } from '../../ui/Panel'
import { PageTitle } from '../../ui/PageTitle'

// One group of options, shown as pill buttons (real radio buttons underneath, so the keyboard and screen readers work).
function Choice<K extends keyof Settings>({ setting, legend, options, note }: { setting: K; legend: string; options: { value: Settings[K]; label: string; lang?: string }[]; note?: string }) {
  const value = useSettings((s) => s[setting])
  const set = useSettings((s) => s.set)
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div className="flex w-full flex-wrap gap-2">
        {options.map((option) => (
          <label key={String(option.value)}>
            <input type="radio" name={setting} value={String(option.value)} checked={value === option.value} onChange={() => set(setting, option.value)} />
            <span lang={option.lang}>{option.label}</span>
          </label>
        ))}
      </div>
      {note && <p className="mt-2 mb-0 text-panel-soft">{note}</p>}
    </fieldset>
  )
}

export default function SettingsPage() {
  const { t } = useTranslation()
  return (
    <div className="inner">
      <PageTitle title={t('settings.title')} />
      <h1 className="section-title">{t('settings.title')}</h1>
      <p className="lede mt-4">{t('settings.lede')}</p>
      <Panel className="mt-6 grid max-w-2xl gap-7 p-8">
        <Choice setting="language" legend={t('settings.language')} options={[{ value: 'en', label: 'English', lang: 'en' }, { value: 'hi', label: 'हिन्दी', lang: 'hi' }]} />
        <Choice setting="textSize" legend={t('settings.textSize')} options={(['normal', 'large', 'larger'] as const).map((v) => ({ value: v, label: t(`settings.textSizes.${v}`) }))} />
        <Choice setting="contrast" legend={t('settings.contrast')} options={(['normal', 'high'] as const).map((v) => ({ value: v, label: t(`settings.contrasts.${v}`) }))} />
        <Choice setting="motion" legend={t('settings.motion')} options={(['system', 'reduced', 'full'] as const).map((v) => ({ value: v, label: t(`settings.motions.${v}`) }))} />
        <Choice setting="cursor" legend={t('settings.cursor')} note={t('settings.cursorNote')} options={(['custom', 'system'] as const).map((v) => ({ value: v, label: t(`settings.cursors.${v}`) }))} />
        <Choice setting="handedness" legend={t('settings.handedness')} note={t('settings.handNote')} options={(['right', 'left'] as const).map((v) => ({ value: v, label: t(`settings.hands.${v}`) }))} />
      </Panel>
    </div>
  )
}
