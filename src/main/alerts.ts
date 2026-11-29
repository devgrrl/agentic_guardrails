import type { MainAlert } from '../shared/types'

type AlertSink = (alert: MainAlert) => void

let sink: AlertSink | null = null

/**
 * Where main-process failures go. Set once the window exists; until then
 * (and if it has gone away) the caller's fallback handles them.
 *
 * Deliberately holds a function rather than importing Electron, so the
 * database and engine layers can report failures without becoming
 * Electron-dependent — the integration suite runs them outside a window.
 */
export function setAlertSink(fn: AlertSink | null): void {
  sink = fn
}

/**
 * Report a main-process failure to the player. Nothing in the main process
 * is visible to them otherwise, so a failure with no route out here is a
 * failure that happened silently.
 */
// `cause` is `unknown` because JavaScript can throw any value, not only an
// Error. Declaring it `Error` would be an assertion the compiler cannot back,
// and the first `throw 'oops'` would crash the reporter itself.
export function reportToUser(message: string, cause?: unknown): void {
  const detail =
    cause instanceof Error ? cause.message : cause === undefined ? undefined : String(cause)
  console.error(message, cause ?? '')
  sink?.({ message, detail })
}
