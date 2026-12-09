import type { HTMLAttributes } from 'react'

// A small rounded label: a word, a category, a guess.
export function Chip({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={['chip', className].filter(Boolean).join(' ')} {...rest} />
}
