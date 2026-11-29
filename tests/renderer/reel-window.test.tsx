/**
 * @vitest-environment jsdom
 *
 * Renderer tests for the part of the UI that had none: the reel window is
 * where the generalisation from "three reels of one row" to "whatever the
 * configuration says" actually lands, and until now it was verified only by
 * screenshots and a clipping scan.
 *
 * These assert structure and provenance — how many reels, how many rows, which
 * positions are marked as winning — not pixels. The question they answer is
 * the one that matters: does the renderer display the engine's outcome, or
 * does it work anything out for itself?
 */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import ReelWindow from '../../src/renderer/src/components/ReelWindow'
import { ThemeContext } from '../../src/renderer/src/themes/context'
import { hackerTheme } from '../../src/renderer/src/themes/hacker'
import { CHALLENGE_CONFIGURATION, EXTENDED_CONFIGURATION } from '../../src/main/game/configuration'
import type { SlotConfiguration } from '../../src/main/game/configuration'
import type { LineOutcome, SpinResult, SymbolTier } from '../../src/shared/types'

afterEach(cleanup)

const withTheme = (node: React.ReactElement): React.ReactElement => (
  <ThemeContext.Provider value={{ theme: hackerTheme, cycleTheme: () => {} }}>
    {node}
  </ThemeContext.Provider>
)

/** A grid of the configured shape, filled with one tier */
const grid = (config: SlotConfiguration, tier: SymbolTier = 'T1'): SymbolTier[][] =>
  Array.from({ length: config.reelCount }, () => Array.from({ length: config.rows }, () => tier))

const paylinesOf = (
  config: SlotConfiguration
): Array<{ id: string; label: string; rows: number[] }> =>
  config.paylines.map(({ id, label, rows }) => ({ id, label, rows }))

const spinResult = (config: SlotConfiguration, lines: LineOutcome[]): SpinResult => ({
  reels: grid(config),
  lines,
  ruleId: lines[0]?.ruleId ?? 'no-match',
  kind: lines.some((l) => l.win > 0) ? 'triple' : 'none',
  bet: 10,
  win: lines.reduce((sum, l) => sum + l.win, 0),
  multiplier: 1,
  coins: 100,
  isGameOver: false
})

const renderWindow = (
  config: SlotConfiguration,
  result: SpinResult | null = null,
  phase: 'idle' | 'revealed' = 'idle',
  linesPlayed: number = config.paylines.length
): void => {
  render(
    withTheme(
      <ReelWindow
        phase={phase}
        reels={grid(config)}
        paylines={paylinesOf(config)}
        linesPlayed={linesPlayed}
        reelsSpinning={Array.from({ length: config.reelCount }, () => false)}
        result={result}
        burst={null}
      />
    )
  )
}

describe('the window draws the lines the player bought', () => {
  it('lights only the first n paylines, in the order they are bought', () => {
    renderWindow(EXTENDED_CONFIGURATION, null, 'idle', 2)
    expect(document.querySelectorAll('.reels__payline')).toHaveLength(2)
    // Badges appear on both sides of the window, so two lines is four badges
    expect(document.querySelectorAll('.payline-badge')).toHaveLength(4)
    expect(screen.getByLabelText(/2 paylines/)).toBeTruthy()
  })

  it('draws every payline when they are all bought', () => {
    renderWindow(EXTENDED_CONFIGURATION)
    expect(document.querySelectorAll('.reels__payline')).toHaveLength(
      EXTENDED_CONFIGURATION.paylines.length
    )
  })

  it('marks a win on a bought line and cannot mark one on a dark line', () => {
    // The engine never reports an outcome for a line that was not staked, so
    // the fourth payline paying while two are lit is not a state the engine
    // can produce. Asserted anyway: if the renderer ever lit a position from
    // an outcome it was not drawing, that is the renderer deciding.
    const [first, , , fourth] = EXTENDED_CONFIGURATION.paylines
    renderWindow(
      EXTENDED_CONFIGURATION,
      spinResult(EXTENDED_CONFIGURATION, [
        { lineId: first.id, win: 40, ruleId: '3x-T1' },
        { lineId: fourth.id, win: 40, ruleId: '3x-T1' }
      ]),
      'revealed',
      2
    )
    const won = document.querySelectorAll('.reel__cell--won')
    // Only the first line's positions, never the fourth line's
    expect(won).toHaveLength(first.rows.length)
    expect(document.querySelectorAll('.reels__payline--won')).toHaveLength(1)
  })
})

describe('reel window renders the configured machine', () => {
  it('renders three reels of one row for the classic machine', () => {
    renderWindow(CHALLENGE_CONFIGURATION)
    expect(screen.getAllByRole('img')).toHaveLength(3)
    // One row per reel, plus the two half-cut neighbour glyphs
    const cells = document.querySelectorAll('.reel__rest .reel__cell')
    expect(cells).toHaveLength(3 * (1 + 2))
  })

  it('renders five reels of three rows for the five-reel machine', () => {
    renderWindow(EXTENDED_CONFIGURATION)
    expect(screen.getAllByRole('img')).toHaveLength(5)
    // Three rows per reel and no half-cut neighbours on a multi-row window
    const cells = document.querySelectorAll('.reel__rest .reel__cell')
    expect(cells).toHaveLength(5 * 3)
    expect(document.querySelectorAll('.reel__cell--edge')).toHaveLength(0)
  })

  it('sizes the window from the configuration rather than a constant', () => {
    renderWindow(EXTENDED_CONFIGURATION)
    // The window owns the shape; the reels inherit it, so cell size can be
    // derived from rows and every machine gets the same overall height.
    const window_ = document.querySelector('.reels') as HTMLElement
    expect(window_.style.getPropertyValue('--rows')).toBe('3')
    // No half-cut neighbours on a multi-row machine
    expect(window_.style.getPropertyValue('--edge')).toBe('0')
    cleanup()

    renderWindow(CHALLENGE_CONFIGURATION)
    const classic = document.querySelector('.reels') as HTMLElement
    expect(classic.style.getPropertyValue('--rows')).toBe('1')
    expect(classic.style.getPropertyValue('--edge')).toBe('1')
  })

  it('draws one payline per configured line', () => {
    renderWindow(CHALLENGE_CONFIGURATION)
    expect(document.querySelectorAll('.reels__payline')).toHaveLength(1)
    cleanup()

    renderWindow(EXTENDED_CONFIGURATION)
    expect(document.querySelectorAll('.reels__payline')).toHaveLength(5)
  })

  it('numbers the paylines only when there is more than one', () => {
    renderWindow(CHALLENGE_CONFIGURATION)
    expect(document.querySelectorAll('.payline-badge')).toHaveLength(0)
    cleanup()

    renderWindow(EXTENDED_CONFIGURATION)
    // Badges down both sides of the window, as on a cabinet
    expect(document.querySelectorAll('.payline-badge')).toHaveLength(10)
  })

  it('gives each payline its own index, so several can be told apart', () => {
    renderWindow(EXTENDED_CONFIGURATION)
    const indices = [...document.querySelectorAll('.reels__payline')].map((line) =>
      (line as SVGElement).style.getPropertyValue('--line')
    )
    expect(indices).toEqual(['0', '1', '2', '3', '4'])
  })

  it('announces the machine shape to a screen reader', () => {
    renderWindow(EXTENDED_CONFIGURATION)
    expect(screen.getByRole('group').getAttribute('aria-label')).toBe(
      'Slot machine reels, 5 reels on 5 paylines'
    )
  })
})

describe('winning positions come from the engine, not from the renderer', () => {
  const config = EXTENDED_CONFIGURATION

  it('marks only the positions on lines the engine says paid', () => {
    // The whole grid is T1, so a renderer re-deriving winners would light
    // everything. Only line-4 (the V) paid.
    const v = config.paylines.find((line) => line.id === 'line-4')!
    renderWindow(
      config,
      spinResult(
        config,
        config.paylines.map((line) => ({
          lineId: line.id,
          win: line.id === 'line-4' ? 500 : 0,
          ruleId: line.id === 'line-4' ? '5x-T1' : 'no-match'
        }))
      ),
      'revealed'
    )

    const won = document.querySelectorAll('.reel__cell--won')
    expect(won).toHaveLength(v.rows.length)
    expect(document.querySelectorAll('.reels__payline--won')).toHaveLength(1)
    expect(document.querySelectorAll('.payline-badge--won')).toHaveLength(2)
  })

  it('marks nothing before the result is revealed', () => {
    renderWindow(
      config,
      spinResult(config, [{ lineId: 'line-1', win: 900, ruleId: '5x-T1' }]),
      'idle'
    )
    expect(document.querySelectorAll('.reel__cell--won')).toHaveLength(0)
  })

  it('marks nothing when no line paid', () => {
    renderWindow(
      config,
      spinResult(
        config,
        config.paylines.map((line) => ({ lineId: line.id, win: 0, ruleId: 'no-match' }))
      ),
      'revealed'
    )
    expect(document.querySelectorAll('.reel__cell--won')).toHaveLength(0)
    expect(document.querySelectorAll('.reels__payline--won')).toHaveLength(0)
  })

  it('matches outcomes to lines by id, not by array position', () => {
    // Outcomes deliberately reversed: an index-based renderer would light the
    // wrong line.
    const reversed = [...config.paylines].reverse().map((line) => ({
      lineId: line.id,
      win: line.id === 'line-2' ? 300 : 0,
      ruleId: line.id === 'line-2' ? '3x-T1' : 'no-match'
    }))
    renderWindow(config, spinResult(config, reversed), 'revealed')

    // line-2 is the top row: exactly the five row-0 positions should be lit
    const lit = [...document.querySelectorAll('.reel')].map((reel) =>
      [...reel.querySelectorAll('.reel__rest .reel__cell')].findIndex((cell) =>
        cell.classList.contains('reel__cell--won')
      )
    )
    expect(lit).toEqual([0, 0, 0, 0, 0])
  })
})
