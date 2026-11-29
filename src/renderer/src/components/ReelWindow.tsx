import { useRef } from 'react'
import type { SpinResult, SymbolTier } from '../../../shared/types'
import { SYMBOL_TIERS } from '../../../shared/types'
import type { Phase } from '../hooks/useSpinOrchestrator'
import { useTheme } from '../themes/context'
import ParticleBurst from './ParticleBurst'
import type { Burst } from './ParticleBurst'
import Reel from './Reel'

interface Payline {
  id: string
  label: string
  /** Row index this line takes from each reel */
  rows: number[]
}

interface ReelWindowProps {
  phase: Phase
  /** Reel-major grid of what is showing: reels[reel][row] */
  reels: SymbolTier[][]
  /** Every payline the machine has, in the order they are bought */
  paylines: Payline[]
  /** How many of them the player paid for; the rest are dark */
  linesPlayed: number
  reelsSpinning: boolean[]
  result: SpinResult | null
  burst: Burst | null
  /** Optional extra content in the window row (e.g. the compact icon rail) */
  children?: React.ReactNode
}

/**
 * The stepper window. Reels and rows come from the engine's grid, so the
 * window renders whatever machine is configured rather than assuming three
 * reels of one row.
 *
 * Winning positions are read from the engine's per-line outcomes — the
 * renderer never works out for itself which symbols won.
 *
 * Only the lines the player bought are drawn. Lines are bought in order, so
 * the lit strokes and their numbered badges are the first `linesPlayed` of
 * them, matching what the engine staked and evaluated.
 */
const ReelWindow = ({
  phase,
  reels,
  paylines,
  linesPlayed,
  reelsSpinning,
  result,
  burst,
  children
}: ReelWindowProps): React.ReactElement => {
  const { theme } = useTheme()
  const reelsRef = useRef<HTMLDivElement>(null)

  const strip = SYMBOL_TIERS.map((tier) => theme.glyphs[tier])
  const lit = paylines.slice(0, linesPlayed)
  const rows = reels[0]?.length ?? 1
  const singleRow = rows === 1

  /**
   * Which grid positions sit on a line that paid, matched by line id rather
   * than array position — LineOutcome carries an id precisely so the two
   * lists do not have to stay in the same order.
   */
  const won = reels.map((reel) => reel.map(() => false))
  const paidLines = new Set(
    phase === 'revealed' && result
      ? result.lines.filter((line) => line.win > 0).map((line) => line.lineId)
      : []
  )
  for (const payline of lit) {
    if (!paidLines.has(payline.id)) continue
    payline.rows.forEach((row, reel) => {
      if (won[reel]?.[row] !== undefined) won[reel][row] = true
    })
  }

  /** Strip-adjacent glyphs shown half-cut above/below a single-row window */
  const neighbours = (tier: SymbolTier): { above: string; below: string } => {
    const index = SYMBOL_TIERS.indexOf(tier)
    const count = SYMBOL_TIERS.length
    return {
      above: theme.glyphs[SYMBOL_TIERS[(index + count - 1) % count]],
      below: theme.glyphs[SYMBOL_TIERS[(index + 1) % count]]
    }
  }

  /**
   * One marker per payline, drawn across the reel window. Each point sits at
   * the centre of the cell that line takes from that reel, so a diagonal
   * renders as a diagonal instead of being flattened to the middle row.
   *
   * A one-row machine has a single line through the centre, which is the
   * classic single payline; nothing here is special-cased for it.
   */
  const linePoints = (payline: Payline): string => {
    const points = payline.rows.map((row, reel) => ({
      x: ((reel + 0.5) / reels.length) * 100,
      y: ((row + 0.5) / rows) * 100
    }))
    // Run out to both edges of the window, the way a cabinet payline does,
    // rather than stopping at the centre of the first and last reels.
    const all = [{ x: 0, y: points[0].y }, ...points, { x: 100, y: points[points.length - 1].y }]
    return all.map((p) => `${p.x},${p.y}`).join(' ')
  }

  return (
    <div className="cabinet__window">
      {children}
      <div
        className={`reels ${phase === 'spinning' ? 'reels--spinning' : ''}`}
        style={
          {
            '--rows': rows,
            // 1 when the half-cut neighbour glyphs are shown, 0 otherwise
            '--edge': singleRow ? 1 : 0
          } as React.CSSProperties
        }
        role="group"
        aria-label={`Slot machine reels, ${reels.length} reels on ${lit.length} payline${
          lit.length === 1 ? '' : 's'
        }`}
        ref={reelsRef}
      >
        {/* Numbered badges either side of the window, as a cabinet has, so a
            line can be identified by its number and colour rather than by
            guessing which of several overlapping strokes paid. */}
        {paylines.length > 1 &&
          (['left', 'right'] as const).map((side) => (
            <div className={`payline-badges payline-badges--${side}`} key={side}>
              {lit.map((payline, index) => (
                <span
                  className={`payline-badge ${paidLines.has(payline.id) ? 'payline-badge--won' : ''}`}
                  key={payline.id}
                  style={{ '--line': index } as React.CSSProperties}
                  title={`Line ${index + 1}: ${payline.label}`}
                  aria-hidden={side === 'right'}
                  aria-label={`Line ${index + 1}, ${payline.label}${
                    paidLines.has(payline.id) ? ', paid' : ''
                  }`}
                >
                  {index + 1}
                </span>
              ))}
            </div>
          ))}

        <svg
          className="reels__paylines"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {lit.map((payline, index) => (
            <polyline
              className={`reels__payline ${paidLines.has(payline.id) ? 'reels__payline--won' : ''}`}
              key={payline.id}
              style={{ '--line': index } as React.CSSProperties}
              points={linePoints(payline)}
            >
              <title>{`Line ${index + 1}: ${payline.label}`}</title>
            </polyline>
          ))}
        </svg>
        {reels.map((reel, i) => {
          const edges = singleRow ? neighbours(reel[0]) : null
          const names = reel.map((tier) => theme.names[tier]).join(', ')
          return (
            <Reel
              key={i}
              strip={strip}
              symbols={reel.map((tier) => theme.glyphs[tier])}
              above={edges?.above}
              below={edges?.below}
              label={`reel ${i + 1}: ${reelsSpinning[i] ? 'spinning' : names}`}
              spinning={reelsSpinning[i]}
              winningRows={won[i]}
              winner={won[i].some(Boolean)}
            />
          )
        })}
        <ParticleBurst burst={burst} winColors={theme.confetti} anchorRef={reelsRef} />
      </div>
    </div>
  )
}

export default ReelWindow
