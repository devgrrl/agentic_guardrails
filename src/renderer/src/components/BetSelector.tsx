import { stakeFor } from '../lib/stake'

interface BetSelectorProps {
  /** Every multiplier the engine accepts — the renderer invents none of its own */
  multipliers: readonly number[]
  /** Currently selected multiplier */
  multiplier: number
  /** Cost of one line at 1x */
  spinCost: number
  /** How many lines are lit — every one of them is charged at the multiplier */
  linesPlayed: number
  /** Authoritative balance, for deciding what the player can afford */
  coins: number
  /** True while the reels turn — the stake is locked mid-spin */
  busy: boolean
  onSelect: (multiplier: number) => void
}

/**
 * Stake selector, sitting under the meters where a real cabinet puts its bet
 * keys. Payouts scale with the stake, so the paytable beside it re-reads at
 * the new multiplier the moment this changes.
 *
 * A multiplier the balance cannot cover is disabled rather than hidden: the
 * player can see what a bigger stake would cost and what it would take to
 * reach it. The engine enforces the same rule, so a stale render cannot buy
 * a bet the balance will not support.
 */
const BetSelector = ({
  multipliers,
  multiplier,
  spinCost,
  linesPlayed,
  coins,
  busy,
  onSelect
}: BetSelectorProps): React.ReactElement => {
  return (
    <div className="bet-selector" role="group" aria-label="Bet multiplier">
      <span className="bet-selector__label">bet</span>
      {multipliers.map((m) => {
        const cost = stakeFor(spinCost, linesPlayed, m)
        const affordable = cost <= coins
        const active = m === multiplier
        return (
          <button
            key={m}
            className={`bet-key ${active ? 'bet-key--active' : ''}`}
            onClick={() => onSelect(m)}
            disabled={busy || (!affordable && !active)}
            aria-pressed={active}
            title={affordable ? `Bet ${cost} credits` : `${cost} credits needed`}
          >
            {m}x
          </button>
        )
      })}
    </div>
  )
}

export default BetSelector
