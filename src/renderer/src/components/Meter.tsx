interface MeterProps {
  label: string
  value: number | string
}

/** LED-style cabinet meter (WINNER PAID / CREDITS / BET) */
const Meter = ({ label, value }: MeterProps): React.ReactElement => {
  return (
    <div className="meter" role="img" aria-label={`${label}: ${value}`}>
      <span className="meter__label" aria-hidden="true">
        {label}
      </span>
      <span className="meter__value" aria-hidden="true">
        {value}
      </span>
    </div>
  )
}

export default Meter
