export interface AppError {
  /** Bumped on every report so an identical repeat still re-renders */
  id: number
  /** Short sentence naming what failed */
  message: string
  /** The underlying error text, when there is one */
  detail?: string
}

type Listener = (error: AppError | null) => void

const listeners = new Set<Listener>()
let current: AppError | null = null
let nextId = 1

/**
 * Strip Electron's "Error invoking remote method 'x':" wrapper for display.
 * Takes `unknown` because a throw is not required to be an Error — this is
 * the function that makes an arbitrary thrown value safe to render.
 */
export function messageOf(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/**
 * Report a failure to the player. A plain module rather than React context
 * because the callers are not all components — the synth reports from a
 * module singleton, and main-process failures arrive from an IPC listener.
 *
 * Only the most recent failure is kept: this is a status line, not a log.
 */
export function reportError(message: string, cause?: unknown): void {
  const detail = cause === undefined ? undefined : messageOf(cause)
  console.error(message, cause ?? '')
  current = { id: nextId++, message, detail }
  for (const listener of listeners) listener(current)
}

export function clearError(): void {
  current = null
  for (const listener of listeners) listener(null)
}

export function subscribeToErrors(listener: Listener): () => void {
  listeners.add(listener)
  if (current) listener(current)
  return () => {
    listeners.delete(listener)
  }
}
