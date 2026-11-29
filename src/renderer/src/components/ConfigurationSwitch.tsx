interface ConfigurationSwitchProps {
  /** Machines the engine will accept, supplied by the engine itself */
  configurations: Array<{ id: string; name: string }>
  current: string
  disabled: boolean
  onSelect: (id: string) => void
}

/**
 * Switches which configured machine is running.
 *
 * This is the visible proof that reel count, paylines, symbol set and payout
 * table are data: the same engine and the same renderer produce a three-reel
 * single-line classic or a five-reel five-line machine depending only on
 * which configuration is selected.
 *
 * Switching starts a fresh session, because the stake and the symbol set
 * change with the machine and reinterpreting a balance across them would be
 * meaningless. The engine enforces that; this only asks.
 *
 * Gated by FEATURES.configurationSwitch — see lib/features.ts for why the
 * flag hides a control rather than branching behaviour.
 */
const ConfigurationSwitch = ({
  configurations,
  current,
  disabled,
  onSelect
}: ConfigurationSwitchProps): React.ReactElement | null => {
  if (configurations.length < 2) return null

  return (
    <div className="config-switch" role="group" aria-label="Machine">
      <span className="config-switch__label">machine</span>
      {configurations.map((configuration) => (
        <button
          className={`config-switch__key ${
            configuration.id === current ? 'config-switch__key--active' : ''
          }`}
          key={configuration.id}
          onClick={() => onSelect(configuration.id)}
          disabled={disabled || configuration.id === current}
          aria-pressed={configuration.id === current}
          title={`Play the ${configuration.name} machine — starts a new session`}
        >
          {configuration.name}
        </button>
      ))}
    </div>
  )
}

export default ConfigurationSwitch
