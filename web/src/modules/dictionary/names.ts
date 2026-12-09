// Picks which name to show first. In Hindi the Hindi name leads when someone has written it; otherwise the English one
// does. `lang` goes on the element, so a screen reader pronounces each name in its own language.

export interface Name {
  text: string
  lang: 'en' | 'hi'
}

export function namesOf(item: { name_en: string; name_hi: string }, language: string): { main: Name; alt: Name | null } {
  const en: Name = { text: item.name_en, lang: 'en' }
  const hi: Name | null = item.name_hi ? { text: item.name_hi, lang: 'hi' } : null
  if (language === 'hi' && hi) return { main: hi, alt: en }
  return { main: en, alt: hi }
}
