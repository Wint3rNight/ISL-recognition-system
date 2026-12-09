import type { HTMLAttributes } from 'react'

// A frosted glass panel. Text on it uses the panel's own ink, so it stays readable over any sky.
export function Panel({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={['panel', className].filter(Boolean).join(' ')} {...rest} />
}
