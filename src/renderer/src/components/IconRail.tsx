export type PanelId = 'paytable' | 'history' | 'top10' | 'keys'

const PANEL_BUTTONS: Array<{
  id: PanelId
  glyph: string
  label: string
  title: string
  aria: string
}> = [
  { id: 'paytable', glyph: '$', label: 'pays', title: 'Paytable', aria: 'Show the payout table' },
  {
    id: 'history',
    glyph: '≡',
    label: 'log',
    title: 'Spin history',
    aria: 'Show your recent spins'
  },
  { id: 'top10', glyph: '#', label: 'top10', title: 'Top 10', aria: 'Show the top players' },
  {
    id: 'keys',
    glyph: '⌨',
    label: 'keys',
    title: 'Keyboard controls',
    aria: 'Show keyboard controls'
  }
]

interface IconRailProps {
  onOpen: (panel: PanelId) => void
}

/**
 * Compact-mode panel launchers inside the cabinet window (on wide screens
 * the paytable and leaderboard are inline, and the log has a deck key).
 * Audio lives on the button deck in both modes.
 */
const IconRail = ({ onOpen }: IconRailProps): React.ReactElement => {
  return (
    <nav className="icon-rail" aria-label="Machine controls">
      {PANEL_BUTTONS.map(({ id, glyph, label, title, aria }) => (
        <button
          className="icon-button"
          onClick={() => onOpen(id)}
          title={title}
          aria-label={aria}
          key={id}
        >
          <span className="icon-button__glyph" aria-hidden="true">
            {glyph}
          </span>
          <span className="icon-button__label" aria-hidden="true">
            {label}
          </span>
        </button>
      ))}
    </nav>
  )
}

export default IconRail
