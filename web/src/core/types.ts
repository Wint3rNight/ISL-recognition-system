// The catalog as the API sends it (backend/catalog/serializers.py). Names come in English and Hindi; a Hindi name can
// be empty while nobody has written it yet.

// One page of a long list. `next` and `previous` are full URLs, or null at the ends.
export interface Page<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

// A sign or a category mentioned inside another record.
export interface SignRef {
  slug: string
  name_en: string
  name_hi: string
}

export interface CategoryRef {
  slug: string
  name_en: string
  name_hi: string
}

// A sign in a list: enough for a card. `category` is the category's slug.
export interface SignSummary {
  slug: string
  name_en: string
  name_hi: string
  category: string | null
}

export type Verification = 'unverified' | 'verified'

export interface SignDetail {
  slug: string
  name_en: string
  name_hi: string
  category: CategoryRef | null
  notes: string
  verification: Verification
  related: SignRef[]
}

export interface Category {
  slug: string
  name_en: string
  name_hi: string
  sign_count: number
}

export interface Phrase {
  slug: string
  text_en: string
  text_hi: string
  situations: string[]
  is_emergency: boolean
}
