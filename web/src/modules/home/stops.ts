// The home page journey's stops, one per section, in order, with where each one's button goes (none yet for the
// sections still to come).
export const STOPS = [
  { key: 'translate', to: '/translate' },
  { key: 'talk', to: '/talk/quick' },
  { key: 'dictionary', to: '/dictionary' },
  { key: 'learn', to: null },
  { key: 'play', to: null },
  { key: 'community', to: null },
  { key: 'how', to: '/how-it-works' },
] as const

// From this stop on the sun has set and the world is dark, so the page switches to its dark glass and light text.
export const DARK_FROM = 4
