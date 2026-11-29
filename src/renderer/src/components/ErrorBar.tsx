import { useEffect, useState } from 'react'
import { clearError, subscribeToErrors } from '../lib/errors'
import type { AppError } from '../lib/errors'

/**
 * Failure line pinned to the bottom of the window. Renders nothing at all
 * until something fails, which in normal play is never — every failure it
 * can show is either an IPC/database fault or a broken audio device.
 *
 * It does not auto-dismiss: a failure the player blinked and missed is not
 * meaningfully different from one that was never shown.
 */
const ErrorBar = (): React.ReactElement | null => {
  const [error, setError] = useState<AppError | null>(null)

  useEffect(() => subscribeToErrors(setError), [])

  if (!error) return null

  return (
    <div className="error-bar" role="alert">
      <span className="error-bar__label">error</span>
      <span className="error-bar__message">{error.message}</span>
      {error.detail && <span className="error-bar__detail">{error.detail}</span>}
      <button className="error-bar__dismiss" onClick={clearError} aria-label="Dismiss error">
        ×
      </button>
    </div>
  )
}

export default ErrorBar
