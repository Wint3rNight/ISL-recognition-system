// The seven sections, in nav order, with their colour token. On a phone the first four get their own tab and the rest
// sit under "More" (`phone: false`).
export const SECTIONS = [
  { key: 'translate', to: '/translate', color: 'var(--c-translate)', phone: true },
  { key: 'talk', to: '/talk', color: 'var(--c-talk)', phone: true },
  { key: 'dictionary', to: '/dictionary', color: 'var(--c-dictionary)', phone: true },
  { key: 'learn', to: '/learn', color: 'var(--c-learn)', phone: true },
  { key: 'play', to: '/play', color: 'var(--c-play)', phone: false },
  { key: 'community', to: '/community', color: 'var(--c-community)', phone: false },
  { key: 'how', to: '/how-it-works', color: 'var(--c-how)', phone: false },
] as const

export type SectionKey = (typeof SECTIONS)[number]['key']

// Which section a path belongs to: a section's key, "home" for the front page, or the first part of the path for
// anything else ("settings").
export function sectionOf(pathname: string): string {
  const first = pathname.split('/')[1] ?? ''
  if (!first) return 'home'
  return SECTIONS.find((section) => section.to === `/${first}`)?.key ?? first
}
