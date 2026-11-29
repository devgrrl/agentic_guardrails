import Meter from './Meter'

interface MeterDeckProps {
  winnerPaid: number
  credits: number
  /** What the next spin costs, i.e. spinCost * multiplier */
  bet: number
}

/** The cabinet's LED meter strip: WINNER PAID / CREDITS / BET */
const MeterDeck = ({ winnerPaid, credits, bet }: MeterDeckProps): React.ReactElement => {
  return (
    <div className="cabinet__meters">
      <Meter label="winner paid" value={winnerPaid} />
      <Meter label="credits" value={credits} />
      <Meter label="bet" value={bet} />
    </div>
  )
}

export default MeterDeck
