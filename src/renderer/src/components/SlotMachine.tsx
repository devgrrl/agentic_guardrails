import { useEffect, useMemo, useState } from 'react'
import { synth } from '../audio/synth'
import type { Game } from '../hooks/useGame'
import { useAutoSpin } from '../hooks/useAutoSpin'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import type { Shortcut } from '../hooks/useKeyboardShortcuts'
import { useSpinOrchestrator } from '../hooks/useSpinOrchestrator'
import { FEATURES } from '../lib/features'
import { stakeFor } from '../lib/stake'
import { useTheme } from '../themes/context'
import BetSelector from './BetSelector'
import ButtonDeck from './ButtonDeck'
import ConfigurationSwitch from './ConfigurationSwitch'
import DataPanelModals from './DataPanelModals'
import GameOverModal from './GameOverModal'
import IconRail from './IconRail'
import type { PanelId } from './IconRail'
import LeaderboardPanel from './LeaderboardPanel'
import LineSelector from './LineSelector'
import MeterDeck from './MeterDeck'
import PaytablePanel from './PaytablePanel'
import ReelWindow from './ReelWindow'
import ResultBanner from './ResultBanner'

/** Below this width the data panels collapse into rail buttons + modals */
const COMPACT_QUERY = '(max-width: 64rem)'

/** Keyboard control is opt-out and the choice persists */
const KEYBOARD_KEY = 'slot.keyboard'

function readKeyboardPreference(): boolean {
  try {
    return localStorage.getItem(KEYBOARD_KEY) !== '0'
  } catch {
    return true
  }
}

/**
 * Composition root for the machine: wires the engine mirror (useGame), the
 * spin presentation timeline, and auto-spin into the cabinet's components.
 */
const SlotMachine = ({ game }: { game: Game }): React.ReactElement => {
  const { theme, cycleTheme } = useTheme()
  const spin = useSpinOrchestrator(game)
  const auto = useAutoSpin({
    phase: spin.phase,
    canSpin: game.state?.canSpin ?? false,
    isGameOver: game.state?.isGameOver ?? false,
    spin: spin.spin
  })

  const compact = useMediaQuery(COMPACT_QUERY)
  const [openPanel, setOpenPanel] = useState<PanelId | null>(null)
  const [muted, setMuted] = useState(synth.muted)
  const [keyboardOn, setKeyboardOn] = useState(readKeyboardPreference)

  const toggleKeyboard = (): void =>
    setKeyboardOn((on) => {
      try {
        localStorage.setItem(KEYBOARD_KEY, on ? '0' : '1')
      } catch {
        // A blocked storage API must not stop the toggle working this session
      }
      return !on
    })

  // The paytable and leaderboard are inline on big screens, so their modals
  // close when the layout widens. The log and the keyboard legend have no
  // inline home and stay modal in both layouts.
  const MODAL_ONLY: PanelId[] = ['history', 'keys']
  useEffect(() => {
    if (!compact && openPanel !== null && !MODAL_ONLY.includes(openPanel)) setOpenPanel(null)
    // MODAL_ONLY is a literal constant, not reactive state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact, openPanel])

  const state = game.state
  const busy = spin.phase === 'spinning'

  // The paytable is shaped by which machine is running and scaled by the
  // stake, so both invalidate it. Switching machines with the multiplier
  // unchanged used to leave the previous machine's rules on screen.
  const paytableKey = `${state?.configurationId ?? ''}:${state?.multiplier ?? 1}`

  // Every binding calls an action that already exists — the keyboard presses
  // the same buttons the mouse does, and can never reach a different path.
  const shortcuts: Shortcut[] = useMemo(
    () =>
      !state
        ? []
        : [
            {
              key: ' ',
              label: 'Space',
              description: 'spin',
              run: () => void spin.spin(),
              disabled: busy || !state.canSpin
            },
            ...state.betMultipliers.map((m, i) => ({
              key: String(i + 1),
              label: String(i + 1),
              description: `bet ${m}x (${stakeFor(state.spinCost, state.linesPlayed, m)} credits)`,
              run: () => void game.setBet(m),
              disabled: busy || stakeFor(state.spinCost, state.linesPlayed, m) > state.coins
            })),
            {
              key: 'a',
              label: 'A',
              description: 'arm auto-spin',
              run: auto.toggle,
              disabled: busy
            },
            {
              key: 'i',
              label: 'I',
              description: 'insert credits',
              run: () => void game.insertCredits(),
              disabled: busy
            },
            {
              key: 't',
              label: 'T',
              description: 'next theme',
              run: () => cycleTheme(),
              disabled: false
            },
            {
              key: 'm',
              label: 'M',
              description: 'mute / unmute',
              run: () => setMuted(synth.toggleMute()),
              disabled: false
            },
            // Only offered where they do something: on a wide screen the
            // paytable and leaderboard are already on the page, and a key
            // that silently does nothing is worse than no key.
            ...(compact
              ? [
                  {
                    key: 'p',
                    label: 'P',
                    description: 'paytable',
                    run: (): void => setOpenPanel('paytable'),
                    disabled: false
                  },
                  {
                    key: 'o',
                    label: 'O',
                    description: 'top 10',
                    run: (): void => setOpenPanel('top10'),
                    disabled: false
                  }
                ]
              : []),
            {
              key: 'l',
              label: 'L',
              description: 'spin log',
              run: () => setOpenPanel('history'),
              disabled: false
            },
            {
              key: 'r',
              label: 'R',
              description: 'reset to a fresh balance',
              run: () => void spin.restart(),
              disabled: busy
            },
            {
              key: '?',
              label: '?',
              description: 'this list',
              run: () => setOpenPanel('keys'),
              disabled: false
            }
          ],
    [state, busy, spin, game, auto, cycleTheme, compact]
  )

  // Never past an open dialog: a window-level Space binding would spin the
  // machine instead of activating the focused button inside it.
  const modalOpen = openPanel !== null || (spin.phase === 'revealed' && !!state?.isGameOver)
  useKeyboardShortcuts(shortcuts, keyboardOn && !modalOpen)

  if (!state) return <></>

  // While the reels turn, show the post-bet balance (both numbers come from
  // the engine's result — nothing is computed here)
  const displayCoins =
    spin.phase === 'spinning' && spin.result ? spin.result.coins - spin.result.win : state.coins
  const winnerPaid = spin.phase === 'revealed' && spin.result ? spin.result.win : 0
  const jackpot = spin.phase === 'revealed' && spin.result?.kind === 'jackpot'

  return (
    <div className={`layout ${compact ? 'layout--compact' : ''}`}>
      {FEATURES.configurationSwitch && (
        <ConfigurationSwitch
          configurations={state.configurations}
          current={state.configurationId}
          disabled={busy}
          onSelect={(id) => void game.setConfiguration(id)}
        />
      )}

      {!compact && (
        <div className="layout__side">
          <PaytablePanel glyphs={theme.glyphs} names={theme.names} refreshKey={paytableKey} />
          <LeaderboardPanel playerName={state.playerName} refreshKey={spin.dataVersion} />
        </div>
      )}

      <div className="layout__center">
        <div className={`cabinet ${jackpot ? 'cabinet--jackpot' : ''}`}>
          <div className="cabinet__marquee">
            <h1 className="cabinet__title">SLOT.MACHINE</h1>
            <div className="cabinet__lights" aria-hidden="true" />
            <span className="cabinet__player">player: {state.playerName}</span>
          </div>

          <ReelWindow
            phase={spin.phase}
            reels={spin.reels}
            paylines={state.paylines}
            linesPlayed={state.linesPlayed}
            reelsSpinning={spin.reelsSpinning}
            result={spin.result}
            burst={spin.burst}
          >
            {/* Wide screens show the paytable and leaderboard inline instead */}
            {compact && <IconRail onOpen={setOpenPanel} />}
          </ReelWindow>

          <ResultBanner
            phase={spin.phase}
            result={spin.result}
            error={game.error}
            prompt={`PLAY ${state.bet} CREDITS`}
            coins={state.coins}
          />

          <MeterDeck winnerPaid={winnerPaid} credits={displayCoins} bet={state.bet} />

          <LineSelector
            available={state.paylines.length}
            linesPlayed={state.linesPlayed}
            spinCost={state.spinCost}
            multiplier={state.multiplier}
            coins={state.coins}
            busy={spin.phase === 'spinning'}
            onSelect={(n) => void game.setLines(n)}
          />

          <BetSelector
            multipliers={state.betMultipliers}
            multiplier={state.multiplier}
            spinCost={state.spinCost}
            linesPlayed={state.linesPlayed}
            coins={state.coins}
            busy={spin.phase === 'spinning'}
            onSelect={(m) => void game.setBet(m)}
          />

          <ButtonDeck
            auto={auto}
            busy={spin.phase === 'spinning'}
            canSpin={state.canSpin}
            bet={state.bet}
            startCoins={state.startCoins}
            showLog={!compact}
            muted={muted}
            onToggleMute={() => setMuted(synth.toggleMute())}
            onOpenLog={() => setOpenPanel('history')}
            onOpenKeys={() => setOpenPanel('keys')}
            onSpin={() => void spin.spin()}
            onInsert={() => void game.insertCredits()}
            onReset={() => void spin.restart()}
            onNewGame={() => void game.exit()}
          />
        </div>
      </div>

      <DataPanelModals
        open={openPanel}
        onClose={() => setOpenPanel(null)}
        playerName={state.playerName}
        refreshKey={spin.dataVersion}
        paytableKey={paytableKey}
        shortcuts={shortcuts}
        keyboardEnabled={keyboardOn}
        onToggleKeyboard={toggleKeyboard}
      />

      {spin.phase === 'revealed' && state.isGameOver && (
        <GameOverModal
          coins={state.coins}
          startCoins={state.startCoins}
          onReset={() => void spin.restart()}
          onInsert={() => void game.insertCredits()}
          onNewGame={() => void game.exit()}
        />
      )}
    </div>
  )
}

export default SlotMachine
