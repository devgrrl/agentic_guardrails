import { stakeFor } from '../lib/stake'

interface LineSelectorProps {
  /** How many paylines the machine has — the renderer invents no count of its own */
  available: number
  /** How many are currently lit */
  linesPlayed: number
  /** Cost of one line at 1x */
  spinCost: number
  /** Selected stake multiplier, which every line is charged at */
  multiplier: number
  /** Authoritative balance, for deciding what the player can afford */
  coins: number
  /** True while the reels turn — the stake is locked mid-spin */
  busy: boolean
  onSelect: (lines: number) => void
}

/**
 * Line selector, sitting above the stake keys the way a cabinet stacks
 * LINES over BET.
 *
 * Lines are bought in order, so choosing three lights paylines 1-3 and
 * leaves the rest dark — the numbered badges beside the reel window follow
 * this exactly. Each line costs one base stake at the current multiplier, so
 * fewer lines is a cheaper spin with fewer ways to win rather than a
 * worse-value one: per-line odds and payouts do not move.
 *
 * A count the balance cannot cover is disabled rather than hidden, on the
 * same principle as the stake keys — the player can see what the next one up
 * would cost. The engine enforces the same rule, so a stale render cannot
 * buy a line the balance will not support.
 */
const LineSelector = ({
  available,
  linesPlayed,
  spinCost,
  multiplier,
  coins,
  busy,
  onSelect
}: LineSelectorProps): React.ReactElement | null => {
  // A single-line machine has no choice to offer, and a control with one
  // option is furniture. The classic cabinet simply does not show this row.
  if (available < 2) return null

  return (
    <div className="bet-selector" role="group" aria-label="Paylines played">
      <span className="bet-selector__label">lines</span>
      {Array.from({ length: available }, (_, i) => i + 1).map((count) => {
        const cost = stakeFor(spinCost, count, multiplier)
        const affordable = cost <= coins
        const active = count === linesPlayed
        return (
          <button
            key={count}
            className={`bet-key ${active ? 'bet-key--active' : ''}`}
            onClick={() => onSelect(count)}
            disabled={busy || (!affordable && !active)}
            aria-pressed={active}
            title={
              affordable
                ? `Play ${count} line${count === 1 ? '' : 's'} for ${cost} credits`
                : `${cost} credits needed`
            }
          >
            {count}
          </button>
        )
      })}
    </div>
  )
}

export default LineSelector
