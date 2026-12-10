// The reader's settings and their defaults. Plain data: the web app applies them to the page, a mobile app could too.

export type TextSize = 'normal' | 'large' | 'larger'
export type Contrast = 'normal' | 'high'
export type Motion = 'system' | 'reduced' | 'full'
export type Handedness = 'right' | 'left'
export type Language = 'en' | 'hi'
export type Cursor = 'custom' | 'system'

export interface Settings {
  textSize: TextSize
  contrast: Contrast
  motion: Motion
  handedness: Handedness
  language: Language
  cursor: Cursor
}

export const DEFAULT_SETTINGS: Settings = {
  textSize: 'normal',
  contrast: 'normal',
  motion: 'system',
  handedness: 'right',
  language: 'en',
  cursor: 'custom',
}
