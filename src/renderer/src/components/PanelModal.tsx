import { useRef } from 'react'
import { useFocusTrap } from '../hooks/useFocusTrap'

interface PanelModalProps {
  label: string
  onClose: () => void
  children: React.ReactNode
}

/**
 * Small-screen host for the data panels: the same panel component renders
 * inside a dismissable modal instead of the sidebar.
 */
const PanelModal = ({ label, onClose, children }: PanelModalProps): React.ReactElement => {
  const surface = useRef<HTMLDivElement>(null)
  useFocusTrap(surface, onClose)

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
    >
      <div className="panel-modal" ref={surface} onClick={(e) => e.stopPropagation()}>
        {children}
        <button className="text-button" onClick={onClose} autoFocus>
          close [esc]
        </button>
      </div>
    </div>
  )
}

export default PanelModal
