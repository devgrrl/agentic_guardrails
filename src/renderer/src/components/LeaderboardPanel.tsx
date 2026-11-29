import { useEffect, useState } from 'react'
import { reportError } from '../lib/errors'
import type { LeaderboardEntry } from '../../../shared/types'

interface LeaderboardPanelProps {
  /** Highlight the current player's row */
  playerName: string
  /** Bump to re-fetch (e.g. after every revealed spin) */
  refreshKey: number
}

/**
 * Live top-10, refreshed after every spin. Ranked by net winnings per spin,
 * so neither a long grind nor the bill acceptor can buy a position — the
 * columns show the totals the rate is computed from.
 */
const LeaderboardPanel = ({
  playerName,
  refreshKey
}: LeaderboardPanelProps): React.ReactElement => {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    window.api
      .getLeaderboard()
      .then((next) => {
        setEntries(next)
        setError(false)
      })
      .catch((err) => {
        reportError('Could not load the leaderboard', err)
        setError(true)
      })
  }, [refreshKey])

  return (
    <section className="panel" aria-label="Leaderboard">
      <h2 className="panel__title">TOP.10</h2>
      <p className="panel__hint">by winnings per spin</p>
      {error && <p className="name-entry__error">failed to load leaderboard</p>}
      {!error && !entries && <p className="panel__hint">loading…</p>}
      {entries && entries.length === 0 && <p className="panel__hint">no players yet</p>}
      {entries && entries.length > 0 && (
        <div className="paytable">
          <div className="paytable__row leaderboard__head">
            <span className="leaderboard__rank">#</span>
            <span className="leaderboard__name">player</span>
            <span className="leaderboard__stat">won</span>
            <span className="leaderboard__stat">spins</span>
          </div>
          {entries.map((entry, i) => (
            <div
              className={`paytable__row ${entry.name === playerName ? 'leaderboard__row--me' : ''}`}
              key={`${entry.name}-${i}`}
            >
              <span className="leaderboard__rank">{i + 1}</span>
              <span className="leaderboard__name">{entry.name}</span>
              <span
                className="leaderboard__stat"
                title={`${(entry.winnings / entry.total_spins).toFixed(2)} per spin`}
              >
                {entry.winnings}
              </span>
              <span className="leaderboard__stat">{entry.total_spins}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export default LeaderboardPanel
