/**
 * @vitest-environment jsdom
 *
 * The paytable is fetched from the engine and cached against a key, so the
 * key has to name everything that shapes the table. It did not: it carried
 * only the stake multiplier, and switching machines with the stake unchanged
 * left the previous machine's rules on screen.
 *
 * The screenshot harness could not catch this — it switches machines by
 * reloading the page, which remounts everything. These tests pin the cache
 * contract directly.
 */
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PaytablePanel from '../../src/renderer/src/components/PaytablePanel'
import { hackerTheme } from '../../src/renderer/src/themes/hacker'
import { CHALLENGE_CONFIGURATION, EXTENDED_CONFIGURATION } from '../../src/main/game/configuration'
import { getPayoutTable } from '../../src/main/game/rules'
import type { GameApi, PayoutLine } from '../../src/shared/types'

afterEach(cleanup)

const unused = (name: string): (() => never) => {
  return () => {
    throw new Error(`${name} is not part of this test`)
  }
}

/**
 * A full GameApi so the stub satisfies the real contract rather than being
 * cast into place. Every method the panel does not call refuses to run, so a
 * component reaching past getPayoutTable fails loudly instead of silently.
 */
const stubApi = (getPayoutTable: () => Promise<PayoutLine[]>): GameApi => ({
  getPayoutTable,
  newGame: unused('newGame'),
  spin: unused('spin'),
  restart: unused('restart'),
  insertCredits: unused('insertCredits'),
  setBet: unused('setBet'),
  setLines: unused('setLines'),
  setConfiguration: unused('setConfiguration'),
  endSession: unused('endSession'),
  getLeaderboard: unused('getLeaderboard'),
  getHistory: unused('getHistory'),
  onMainAlert: () => () => {}
})

const panel = (refreshKey: string): React.ReactElement => (
  <PaytablePanel glyphs={hackerTheme.glyphs} names={hackerTheme.names} refreshKey={refreshKey} />
)

describe('the paytable re-reads when the table it shows would differ', () => {
  it('fetches again when the machine changes, with the stake unchanged', async () => {
    // What the engine returns for each machine, at the same 1x stake
    const tables = [
      getPayoutTable(1, CHALLENGE_CONFIGURATION),
      getPayoutTable(1, EXTENDED_CONFIGURATION)
    ]
    let call = 0
    const fetchTable = vi.fn(async () => tables[Math.min(call++, tables.length - 1)])
    window.api = stubApi(fetchTable)

    const { rerender } = render(panel('challenge:1'))
    await waitFor(() => expect(screen.getByText('+500')).toBeTruthy())

    rerender(panel('extended:1'))
    await waitFor(() => expect(fetchTable).toHaveBeenCalledTimes(2))
    // A five-reel payout the classic table has no row for
    await waitFor(() => expect(screen.getByText('+6950')).toBeTruthy())
    // ...and the classic machine's jackpot row is gone
    expect(screen.queryByText('+500')).toBeNull()
  })

  it('fetches again when the stake changes, on the same machine', async () => {
    const fetchTable = vi.fn(async () => getPayoutTable(1, CHALLENGE_CONFIGURATION))
    window.api = stubApi(fetchTable)

    const { rerender } = render(panel('challenge:1'))
    await waitFor(() => expect(fetchTable).toHaveBeenCalledTimes(1))
    rerender(panel('challenge:5'))
    await waitFor(() => expect(fetchTable).toHaveBeenCalledTimes(2))
  })

  it('does not re-fetch while nothing that shapes the table has moved', async () => {
    const fetchTable = vi.fn(async () => getPayoutTable(1, CHALLENGE_CONFIGURATION))
    window.api = stubApi(fetchTable)

    const { rerender } = render(panel('challenge:1'))
    await waitFor(() => expect(fetchTable).toHaveBeenCalledTimes(1))
    rerender(panel('challenge:1'))
    rerender(panel('challenge:1'))
    expect(fetchTable).toHaveBeenCalledTimes(1)
  })
})
