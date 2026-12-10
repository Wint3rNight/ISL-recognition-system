// The home page journey's stops, one per section, in order: where each one's button goes (none for the sections that
// aren't built yet, which say "Coming soon") and whether it shows a small preview of the section.
export const STOPS = [
  { key: 'translate', to: '/translate', preview: true },
  { key: 'talk', to: null, preview: true },
  { key: 'dictionary', to: '/dictionary', preview: true },
  { key: 'learn', to: null, preview: false },
  { key: 'play', to: null, preview: false },
  { key: 'community', to: null, preview: false },
  { key: 'how', to: null, preview: true },
] as const

// From this stop on the sun has set and the world is dark, so the page switches to its dark glass and light text.
export const DARK_FROM = 4
