import { useEffect, useRef, type ReactNode } from 'react'

// A modal on the browser's own <dialog>: the rest of the page can't be reached while it's open, Esc closes it, and
// focus goes back to whatever opened it, unless something else took focus meanwhile (a link in it that opened a page
// moves focus to that page's heading).
export function Dialog({ open, onClose, label, className, children }: { open: boolean; onClose: () => void; label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      opener.current = document.activeElement as HTMLElement | null
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={className}
      onClose={() => {
        onClose()
        const active = document.activeElement
        if (!active || active === document.body || ref.current?.contains(active)) opener.current?.focus()
      }}
    >
      {open && children}
    </dialog>
  )
}
