interface ReelProps {
  /** Full glyph strip (all tiers) shown while spinning */
  strip: string[]
  /** Glyphs at rest, one per visible row of this reel */
  symbols: string[]
  /**
   * Adjacent strip glyphs, half-visible above and below the visible rows.
   * A one-row machine leans on these for the stepper-window look; a taller
   * machine already shows its neighbours, so they are omitted.
   */
  above?: string
  below?: string
  /** Screen-reader description, e.g. "reel 1: coffee" */
  label: string
  spinning: boolean
  /** Which visible rows are part of a winning line */
  winningRows: boolean[]
  /** Any row on this reel won */
  winner: boolean
}

/**
 * CSS reel showing a real stepper window. The visible rows come from the
 * engine's grid, so a reel renders however many positions its configuration
 * gives it — one for the challenge machine, three for the extended one.
 * While spinning, a duplicated glyph strip scrolls in a loop.
 */
const Reel = ({
  strip,
  symbols,
  above,
  below,
  label,
  spinning,
  winningRows,
  winner
}: ReelProps): React.ReactElement => {
  return (
    <div
      className={`reel ${spinning ? 'reel--spinning' : ''} ${winner ? 'reel--winner' : ''}`}
      role="img"
      aria-label={label}
    >
      {spinning ? (
        <div className="reel__strip" aria-hidden="true">
          {[...strip, ...strip].map((glyph, i) => (
            <span className="reel__cell" key={i}>
              {glyph}
            </span>
          ))}
        </div>
      ) : (
        // Recreated when spinning flips false, so the settle animation replays
        <div className="reel__rest" aria-hidden="true">
          {above !== undefined && <span className="reel__cell reel__cell--edge">{above}</span>}
          {symbols.map((glyph, row) => (
            <span
              className={`reel__cell reel__cell--settled ${
                winningRows[row] ? 'reel__cell--won' : ''
              }`}
              key={row}
            >
              {glyph}
            </span>
          ))}
          {below !== undefined && <span className="reel__cell reel__cell--edge">{below}</span>}
        </div>
      )}
      <div className="reel__shade" aria-hidden="true" />
    </div>
  )
}

export default Reel
