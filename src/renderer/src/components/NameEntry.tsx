import { useState } from 'react'

interface NameEntryProps {
  error: string | null
  onStart: (playerName: string) => void
}

const NameEntry = ({ error, onStart }: NameEntryProps): React.ReactElement => {
  const [name, setName] = useState('')
  const trimmed = name.trim()

  return (
    <form
      className="name-entry"
      onSubmit={(e) => {
        e.preventDefault()
        if (trimmed) onStart(trimmed)
      }}
    >
      <h1 className="name-entry__title">SLOT.MACHINE</h1>
      <p className="name-entry__hint">enter player name to boot session</p>
      <input
        className="name-entry__input"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="player name"
        aria-label="Player name"
        maxLength={24}
        autoFocus
      />
      <button className="spin-button" type="submit" disabled={!trimmed}>
        START
      </button>
      {error && <p className="name-entry__error">{error}</p>}
    </form>
  )
}

export default NameEntry
