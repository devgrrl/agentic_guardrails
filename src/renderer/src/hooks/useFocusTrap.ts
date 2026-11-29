import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

/**
 * Keeps Tab inside a modal surface and gives focus back when it closes.
 *
 * Both dialogs in the app need this, and only one had it — focus escaping to
 * the cabinet behind an `aria-modal="true"` surface is the classic
 * screen-reader trap, and being dropped at the top of the document afterwards
 * is the classic keyboard one.
 *
 * @param surface the dialog's focusable container
 * @param onEscape called when Escape is pressed, if the dialog is dismissable
 */
export function useFocusTrap(surface: RefObject<HTMLElement | null>, onEscape?: () => void): void {
  // Captured during render, not in the effect: by the time effects run an
  // autoFocus inside the dialog has already taken focus, so an effect would
  // record the dialog's own button as the opener.
  const opener = useRef<HTMLElement | null>(null)
  if (opener.current === null && typeof document !== 'undefined') {
    opener.current = document.activeElement as HTMLElement | null
  }

  useEffect((): (() => void) => {
    const node = surface.current

    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && onEscape) {
        onEscape()
        return
      }
      if (event.key !== 'Tab' || !node) return

      const focusable = [
        ...node.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ]
      if (focusable.length === 0) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // Only once the dialog has really gone. StrictMode runs this cleanup on
      // a simulated unmount, and restoring focus there would snatch it back
      // from the dialog that just opened.
      requestAnimationFrame(() => {
        if (node && !node.isConnected) opener.current?.focus?.()
      })
    }
  }, [surface, onEscape])
}
