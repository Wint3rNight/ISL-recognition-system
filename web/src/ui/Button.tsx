import type { ButtonHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router'

type Variant = 'glass' | 'primary'

const classes = (variant: Variant, extra?: string) => ['btn', variant === 'primary' && 'btn-primary', extra].filter(Boolean).join(' ')

// A rounded glass button, or a solid one for the main action. Pass `pressed` for a toggle (it sets aria-pressed).
export function Button({ variant = 'glass', pressed, className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; pressed?: boolean }) {
  return <button type={type} className={classes(variant, className)} aria-pressed={pressed} {...rest} />
}

// The same look on a link to another page.
export function ButtonLink({ variant = 'glass', className, ...rest }: LinkProps & { variant?: Variant }) {
  return <Link className={classes(variant, className)} {...rest} />
}
