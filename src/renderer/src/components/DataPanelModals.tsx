import { useTheme } from '../themes/context'
import HistoryPanel from './HistoryPanel'
import KeyboardHelp from './KeyboardHelp'
import type { PanelId } from './IconRail'
import type { Shortcut } from '../hooks/useKeyboardShortcuts'
import LeaderboardPanel from './LeaderboardPanel'
import PanelModal from './PanelModal'
import PaytablePanel from './PaytablePanel'

interface DataPanelModalsProps {
  open: PanelId | null
  onClose: () => void
  playerName: string
  refreshKey: number
  /** Machine and stake — the paytable re-reads when either changes */
  paytableKey: string
  shortcuts: Shortcut[]
  keyboardEnabled: boolean
  onToggleKeyboard: () => void
}

/** Compact-mode hosts: the data panels served one at a time as modals */
const DataPanelModals = ({
  open,
  onClose,
  playerName,
  refreshKey,
  paytableKey,
  shortcuts,
  keyboardEnabled,
  onToggleKeyboard
}: DataPanelModalsProps): React.ReactElement | null => {
  const { theme } = useTheme()
  if (!open) return null

  if (open === 'paytable') {
    return (
      <PanelModal label="Paytable" onClose={onClose}>
        <PaytablePanel glyphs={theme.glyphs} names={theme.names} refreshKey={paytableKey} />
      </PanelModal>
    )
  }
  if (open === 'keys') {
    return (
      <PanelModal label="Keyboard controls" onClose={onClose}>
        <KeyboardHelp shortcuts={shortcuts} enabled={keyboardEnabled} onToggle={onToggleKeyboard} />
      </PanelModal>
    )
  }
  if (open === 'history') {
    return (
      <PanelModal label="Spin history" onClose={onClose}>
        <HistoryPanel glyphs={theme.glyphs} names={theme.names} refreshKey={refreshKey} />
      </PanelModal>
    )
  }
  return (
    <PanelModal label="Leaderboard" onClose={onClose}>
      <LeaderboardPanel playerName={playerName} refreshKey={refreshKey} />
    </PanelModal>
  )
}

export default DataPanelModals
