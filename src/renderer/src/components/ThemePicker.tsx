import { useTheme } from '../themes/context'

/** Cycles hacker → pirate → space; the choice persists across sessions */
const ThemePicker = (): React.ReactElement => {
  const { theme, cycleTheme } = useTheme()
  return (
    <button
      className="text-button"
      onClick={cycleTheme}
      title={`Theme: ${theme.name} — click to switch`}
    >
      theme:{theme.id}
    </button>
  )
}

export default ThemePicker
