import { useEffect } from 'react'

/** One binding: the key that triggers it, what it does, and how to describe it */
export interface Shortcut {
  /** `event.key` value, matched case-insensitively */
  key: string
  /** Shown in the legend and in `aria-keyshortcuts` */
  label: string
  description: string
  run: () => void
  /** Skip while the reels are turning or the action is unavailable */
  disabled?: boolean
}

/** Modifier-free keys are unsafe to intercept while the user is typing */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    target.getAttribute('role') === 'textbox'
  )
}

/**
 * Global keyboard control for the cabinet.
 *
 * Presentation only: every binding calls an action that already exists, so the
 * keyboard is another way to press the same button — it can never reach a
 * different code path or decide an outcome.
 *
 * Bindings are single keys with no modifiers, which is what makes them usable
 * one-handed but also means they must yield while the player is typing a name
 * and must never shadow a browser shortcut. Anything with Ctrl/Cmd/Alt held is
 * left alone.
 */
export function useKeyboardShortcuts(shortcuts: Shortcut[], enabled = true): void {
  useEffect(() => {
    if (!enabled) return undefined

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isTyping(event.target)) return

      const match = shortcuts.find((s) => s.key.toLowerCase() === event.key.toLowerCase())
      if (!match || match.disabled) return

      // Space and Enter would otherwise also activate the focused button,
      // firing the action twice.
      event.preventDefault()
      match.run()
    }

    window.addEventListener('keydown', onKeyDown)
    return (): void => window.removeEventListener('keydown', onKeyDown)
  }, [shortcuts, enabled])
}
