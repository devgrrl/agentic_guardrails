interface AutoSwitchProps {
  on: boolean
  onToggle: () => void
}

/** Physical toggle on the button deck: auto-spin until switched off */
const AutoSwitch = ({ on, onToggle }: AutoSwitchProps): React.ReactElement => {
  return (
    <button
      className={`auto-switch ${on ? 'auto-switch--on' : ''}`}
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      title={on ? 'Auto-spin on — click to stop' : 'Auto-spin: spin until stopped'}
    >
      <span className="auto-switch__label" aria-hidden="true">
        auto
      </span>
      <span className="auto-switch__track" aria-hidden="true">
        <span className="auto-switch__knob" />
      </span>
    </button>
  )
}

export default AutoSwitch
