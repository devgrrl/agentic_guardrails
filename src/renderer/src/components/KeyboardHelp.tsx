import type { Shortcut } from '../hooks/useKeyboardShortcuts'

interface KeyboardHelpProps {
  shortcuts: Shortcut[]
  /** Whether keyboard control is currently active */
  enabled: boolean
  onToggle: () => void
}

/**
 * The keyboard legend. Lists every binding with the key that triggers it, and
 * carries the switch that turns keyboard control on and off.
 *
 * The switch exists because single-key shortcuts are a genuine accessibility
 * trade-off: they are the fastest way to drive the machine without a mouse,
 * and they are exactly what interferes with speech-recognition software and
 * some switch-access devices, which emit stray keystrokes. Anyone they get in
 * the way of can turn them off, and the choice persists.
 */
const KeyboardHelp = ({ shortcuts, enabled, onToggle }: KeyboardHelpProps): React.ReactElement => {
  return (
    <section className="panel" aria-label="Keyboard controls">
      <h2 className="panel__title">KEYBOARD</h2>
      <p className="panel__hint">press a key to work the machine without the mouse</p>

      <button
        className={`text-button kbd-toggle ${enabled ? 'text-button--active' : ''}`}
        onClick={onToggle}
        aria-pressed={enabled}
      >
        keyboard control: {enabled ? 'on' : 'off'}
      </button>

      <dl className="kbd-list">
        {shortcuts.map((shortcut) => (
          <div className="kbd-list__row" key={shortcut.key}>
            <dt>
              <kbd className="kbd">{shortcut.label}</kbd>
            </dt>
            <dd className="kbd-list__desc">{shortcut.description}</dd>
          </div>
        ))}
        <div className="kbd-list__row">
          <dt>
            <kbd className="kbd">Tab</kbd>
          </dt>
          <dd className="kbd-list__desc">move between controls · always available</dd>
        </div>
        <div className="kbd-list__row">
          <dt>
            <kbd className="kbd">Esc</kbd>
          </dt>
          <dd className="kbd-list__desc">close an open panel</dd>
        </div>
      </dl>

      <p className="panel__hint">
        Shortcuts pause while you are typing, and never override a browser shortcut.
      </p>
    </section>
  )
}

export default KeyboardHelp
