import { Link } from 'react-router'

import type { SignSummary } from '../../core/types'
import { namesOf } from './names'

// One sign in the dictionary's grid: its name, the name in the other language when there is one, and its category.
// `back` is the dictionary's search and filter, so the sign page can link back to the same list.
export function SignCard({ sign, categoryName, language, back }: { sign: SignSummary; categoryName?: string; language: string; back: string }) {
  const { main, alt } = namesOf(sign, language)
  return (
    <Link to={`/dictionary/${sign.slug}`} state={{ back }} className="sign-card">
      <span className="sign-card-name" lang={main.lang}>
        {main.text}
      </span>
      {alt && (
        <span className="sign-card-alt" lang={alt.lang}>
          {alt.text}
        </span>
      )}
      {categoryName && <span className="sign-card-cat">{categoryName}</span>}
    </Link>
  )
}
