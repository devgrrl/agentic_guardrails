import type { AutoSpin } from '../hooks/useAutoSpin'
import AudioButton from './AudioButton'
import AutoSwitch from './AutoSwitch'
import SpinButton from './SpinButton'
import ThemePicker from './ThemePicker'

interface ButtonDeckProps {
  auto: AutoSpin
  /** True while the reels are turning — service actions are locked */
  busy: boolean
  canSpin: boolean
  /** What the next spin costs, i.e. base stake x paylines x multiplier */
  bet: number
  startCoins: number
  /** The log and keyboard keys are deck keys only on wide screens */
  showLog: boolean
  muted: boolean
  onToggleMute: () => void
  onOpenLog: () => void
  onOpenKeys: () => void
  onSpin: () => void
  onInsert: () => void
  onReset: () => void
  onNewGame: () => void
}

/**
 * The cabinet's button deck: a 2x2 grid of service keys on the left,
 * the auto switch and SPIN on the right.
 */
const ButtonDeck = ({
  auto,
  busy,
  canSpin,
  bet,
  startCoins,
  showLog,
  muted,
  onToggleMute,
  onOpenLog,
  onOpenKeys,
  onSpin,
  onInsert,
  onReset,
  onNewGame
}: ButtonDeckProps): React.ReactElement => {
  return (
    <div className="cabinet__deck">
      <div className="cabinet__controls">
        <div className="cabinet__services">
          <ThemePicker />
          <button
            className="text-button text-button--gold"
            onClick={onInsert}
            disabled={busy}
            title={`Add ${startCoins} credits to your balance`}
          >
            insert {startCoins}
          </button>
          <button
            className="text-button"
            onClick={onNewGame}
            disabled={busy}
            title="End this session and switch player"
          >
            new game
          </button>
          <button
            className="text-button"
            onClick={onReset}
            disabled={busy}
            title={`Start this player over at ${startCoins} credits`}
          >
            reset
          </button>
        </div>
        <AudioButton muted={muted} onToggle={onToggleMute} className="icon-button--square" />
        {showLog && (
          <>
            <button
              className="icon-button icon-button--square"
              onClick={onOpenLog}
              title="Spin history"
              aria-label="Show your recent spins"
            >
              <span className="icon-button__glyph" aria-hidden="true">
                ≡
              </span>
              <span className="icon-button__label" aria-hidden="true">
                log
              </span>
            </button>
            <button
              className="icon-button icon-button--square"
              onClick={onOpenKeys}
              title="Keyboard controls"
              aria-label="Show keyboard controls"
              aria-keyshortcuts="?"
            >
              <span className="icon-button__glyph" aria-hidden="true">
                ⌨
              </span>
              <span className="icon-button__label" aria-hidden="true">
                keys
              </span>
            </button>
          </>
        )}
      </div>
      <div className="cabinet__deck-right">
        <AutoSwitch on={auto.on} onToggle={auto.toggle} />
        <SpinButton
          disabled={!canSpin}
          spinning={busy}
          cost={bet}
          autoRemaining={auto.remaining}
          onSpin={onSpin}
        />
      </div>
    </div>
  )
}

export default ButtonDeck
