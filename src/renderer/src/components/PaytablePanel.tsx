import { useEffect, useState } from 'react'
import { reportError } from '../lib/errors'
import type { PayoutLine, SymbolTier } from '../../../shared/types'

interface PaytablePanelProps {
  glyphs: Record<SymbolTier, string>
  names: Record<SymbolTier, string>
  /**
   * Re-fetch when this changes. Two things shape the table: which machine is
   * running, and the stake multiplier every payout is scaled by. Both belong
   * in the key — a key carrying only the multiplier left the previous
   * machine's rules on screen after a switch.
   */
  refreshKey: string
}

/** Casino-style odds: "1 in 15,625" */
function formatOdds(probability: number): string {
  if (probability <= 0) return '—'
  return `1 in ${Math.round(1 / probability).toLocaleString()}`
}

/**
 * Always-visible payout rules, fetched over IPC from the engine's own rule
 * table — payouts and odds can never drift from what the evaluator does.
 */
const PaytablePanel = ({ glyphs, names, refreshKey }: PaytablePanelProps): React.ReactElement => {
  const [lines, setLines] = useState<PayoutLine[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    window.api
      .getPayoutTable()
      .then(setLines)
      .catch((err) => {
        reportError('Could not load the paytable', err)
        setError(true)
      })
  }, [refreshKey])

  const renderCombo = (line: PayoutLine): React.ReactElement => {
    if (line.id === 'no-match') {
      return <span className="paytable__combo paytable__combo--text">{line.label}</span>
    }
    return (
      <span className="paytable__combo">
        {line.label.split(' ').map((token, i) =>
          token in glyphs ? (
            <span
              className="paytable__glyph"
              role="img"
              aria-label={names[token as SymbolTier]}
              key={i}
            >
              {glyphs[token as SymbolTier]}
            </span>
          ) : (
            <span className="paytable__any" key={i}>
              any
            </span>
          )
        )}
      </span>
    )
  }

  return (
    // The paytable is the panel that scrolls — thirty rows on the five-reel
    // machine — so it has to be reachable by keyboard, not just by wheel.
    // tabIndex makes the scroll container focusable and arrow-scrollable.
    <section className="panel" aria-label="Paytable" tabIndex={0}>
      <h2 className="panel__title">PAYTABLE</h2>
      <p className="panel__hint">combination · odds · payout</p>
      {error && <p className="name-entry__error">failed to load paytable</p>}
      {!error && !lines && <p className="panel__hint">loading…</p>}
      {lines && (
        <div
          className="paytable"
          // Widest combination on this machine, so the row can scale to fit
          // instead of overflowing a column sized for three reels.
          style={
            {
              '--combo': Math.max(...lines.map((line) => line.label.split(' ').length))
            } as React.CSSProperties
          }
        >
          {lines.map((line) => (
            <div
              className={`paytable__row ${line.jackpot ? 'paytable__row--jackpot' : ''}`}
              key={line.id}
            >
              {renderCombo(line)}
              <span className="paytable__odds">{formatOdds(line.probability)}</span>
              <span className="paytable__win">{line.win > 0 ? `+${line.win}` : '0'}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export default PaytablePanel
