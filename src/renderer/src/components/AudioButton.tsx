interface AudioButtonProps {
  muted: boolean
  onToggle: () => void
  /** Extra class for the host layout (e.g. the deck's square variant) */
  className?: string
}

/** Sound on/off — lives in the cabinet rail (compact) or the deck (wide) */
const AudioButton = ({ muted, onToggle, className = '' }: AudioButtonProps): React.ReactElement => {
  return (
    <button
      className={`icon-button ${muted ? 'icon-button--muted' : ''} ${className}`}
      onClick={onToggle}
      title={muted ? 'Unmute sound' : 'Mute sound'}
      aria-label={muted ? 'Unmute sound' : 'Mute sound'}
      aria-pressed={!muted}
    >
      <span className="icon-button__glyph" aria-hidden="true">
        ♪
      </span>
      <span className="icon-button__label" aria-hidden="true">
        {muted ? 'off' : 'on'}
      </span>
    </button>
  )
}

export default AudioButton
