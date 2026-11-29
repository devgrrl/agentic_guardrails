interface SpinButtonProps {
  disabled: boolean
  spinning: boolean
  cost: number
  /** Spins queued by the auto switch; null when disarmed */
  autoRemaining: number | null
  onSpin: () => void
}

/**
 * The label never changes, so the button never resizes — while spinning it
 * pulses instead. The auto queue count rides in a corner badge, which is
 * absolutely positioned and so can't affect the button's footprint.
 */
const SpinButton = ({
  disabled,
  spinning,
  cost,
  autoRemaining,
  onSpin
}: SpinButtonProps): React.ReactElement => {
  return (
    <button
      className={`spin-button ${spinning ? 'spin-button--spinning' : ''}`}
      disabled={disabled || spinning}
      onClick={onSpin}
      title={
        spinning
          ? 'Reels are spinning'
          : disabled
            ? `You need at least ${cost} credits to spin`
            : autoRemaining !== null
              ? `Start ${autoRemaining} auto-spins`
              : `Spin for ${cost} credits`
      }
    >
      SPIN
      {autoRemaining !== null && (
        <span className="spin-button__count" aria-label={`${autoRemaining} auto-spins queued`}>
          ×{autoRemaining}
        </span>
      )}
    </button>
  )
}

export default SpinButton
