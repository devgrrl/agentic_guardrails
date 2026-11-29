import type { SpinResult } from '../../../shared/types'

interface ResultBannerProps {
  phase: 'idle' | 'spinning' | 'revealed'
  result: SpinResult | null
  error: string | null
  /** Idle prompt, e.g. "PLAY 10 CREDITS" */
  prompt: string
  /** Authoritative balance, announced with the outcome */
  coins: number
}

/**
 * The cabinet's message line — and the single live region for outcomes:
 * screen readers announce wins, losses, and errors from here.
 */
const ResultBanner = ({
  phase,
  result,
  error,
  prompt,
  coins
}: ResultBannerProps): React.ReactElement => {
  if (error) {
    return (
      <div className="message-line message-line--error" role="alert">
        {error}
      </div>
    )
  }

  let content: React.ReactElement
  if (phase === 'revealed' && result) {
    if (result.win > 0) {
      const jackpot = result.kind === 'jackpot'
      content = (
        <span className={`message-line__win ${jackpot ? 'message-line__win--jackpot' : ''}`}>
          {jackpot ? 'JACKPOT! ' : 'WINNER PAID '}+{result.win}
        </span>
      )
    } else {
      content = <span className="message-line__lose">NO MATCH — {result.bet} CREDITS LOST</span>
    }
  } else if (phase === 'spinning') {
    content = <span className="message-line__idle">GOOD LUCK</span>
  } else {
    content = <span className="message-line__idle">{prompt}</span>
  }

  return (
    <div className="message-line" role="status" aria-live="polite">
      {content}
      {/* The visible line shows the win; the balance is on the meters, which
          are not a live region. Without this a screen-reader user hears what
          they won but never what they now have. */}
      {phase === 'revealed' && result && (
        <span className="visually-hidden">. Balance {coins} credits.</span>
      )}
    </div>
  )
}

export default ResultBanner
