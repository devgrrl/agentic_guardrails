import { useEffect, useState } from 'react'
import { reportError } from '../lib/errors'
import type { SpinHistoryEntry, SymbolTier } from '../../../shared/types'

interface HistoryPanelProps {
  glyphs: Record<SymbolTier, string>
  names: Record<SymbolTier, string>
  /** Bump to re-fetch (e.g. after every revealed spin) */
  refreshKey: number
}

/** SQLite stores UTC "YYYY-MM-DD HH:MM:SS"; show compact local time */
function formatTimestamp(utc: string): string {
  const date = new Date(utc.replace(' ', 'T') + 'Z')
  if (Number.isNaN(date.getTime())) return utc
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/**
 * Live house log: every player's spins, read back from the append-only spins
 * table after each spin.
 */
const HistoryPanel = ({ glyphs, names, refreshKey }: HistoryPanelProps): React.ReactElement => {
  const [entries, setEntries] = useState<SpinHistoryEntry[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    window.api
      .getHistory()
      .then((next) => {
        setEntries(next)
        setError(false)
      })
      .catch((err) => {
        reportError('Could not load the spin history', err)
        setError(true)
      })
  }, [refreshKey])

  return (
    <section className="panel panel--scroll" aria-label="Spin history">
      <h2 className="panel__title">SPIN.LOG</h2>
      <p className="panel__hint">all players · newest first · immutable</p>
      {error && <p className="name-entry__error">failed to load history</p>}
      {!error && !entries && <p className="panel__hint">loading…</p>}
      {entries && entries.length === 0 && <p className="panel__hint">no spins recorded yet</p>}
      {entries && entries.length > 0 && (
        <div className="paytable">
          {entries.map((entry, i) => (
            <div className="paytable__row" key={`${entry.timestamp}-${i}`}>
              <span className="history__time">{formatTimestamp(entry.timestamp)}</span>
              <span className="history__player" title={entry.player}>
                {entry.player}
              </span>
              <span className="paytable__combo">
                {entry.symbols.map((tier, j) => (
                  <span
                    className="paytable__glyph history__glyph"
                    role="img"
                    aria-label={names[tier]}
                    key={j}
                  >
                    {glyphs[tier]}
                  </span>
                ))}
              </span>
              <span className={`paytable__win ${entry.win > 0 ? '' : 'history__win--loss'}`}>
                {entry.win > 0 ? `+${entry.win}` : `-${entry.bet}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export default HistoryPanel
