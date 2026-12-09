import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { DEFAULT_SETTINGS, type Settings } from '../core/settings'

interface SettingsState extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

// The settings, kept in localStorage under "ishaara.settings" so they survive a reload.
export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
    }),
    { name: 'ishaara.settings', version: 1 },
  ),
)
