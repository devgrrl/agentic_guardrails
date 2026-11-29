import { useRef } from 'react'
import { useFocusTrap } from '../hooks/useFocusTrap'

interface GameOverModalProps {
  coins: number
  startCoins: number
  onReset: () => void
  onInsert: () => void
  onNewGame: () => void
}

const GameOverModal = ({
  coins,
  startCoins,
  onReset,
  onInsert,
  onNewGame
}: GameOverModalProps): React.ReactElement => {
  const surface = useRef<HTMLDivElement>(null)
  // No Escape handler: game over is not dismissable, the player must choose.
  useFocusTrap(surface)

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Game over">
      <div className="modal" ref={surface}>
        <h2 className="modal__title">GAME OVER</h2>
        <p className="modal__text">{coins} credits left — not enough for another spin.</p>
        <div className="modal__buttons">
          <button className="spin-button" onClick={onReset} autoFocus>
            RESET
          </button>
          <button className="text-button text-button--gold" onClick={onInsert}>
            insert +{startCoins}
          </button>
          <button className="text-button" onClick={onNewGame}>
            new game
          </button>
        </div>
        <p className="modal__text modal__text--fine">
          reset starts this player over at {startCoins} · insert adds {startCoins} and continues ·
          new game switches player
        </p>
      </div>
    </div>
  )
}

export default GameOverModal
