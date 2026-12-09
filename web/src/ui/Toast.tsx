import { useEffect } from 'react'

import { useToast } from './toastStore'

// Shows the current toast for a few seconds in a polite live region, so screen readers read it without interrupting.
export function Toaster() {
  const { message, clear } = useToast()
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(clear, 3200)
    return () => window.clearTimeout(timer)
  }, [message, clear])
  return (
    <div role="status" aria-live="polite">
      {message && (
        <p key={message} className="toast">
          {message}
        </p>
      )}
    </div>
  )
}
