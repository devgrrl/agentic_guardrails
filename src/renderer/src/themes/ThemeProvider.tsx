import { useCallback, useEffect, useState } from 'react'
import { synth } from '../audio/synth'
import { ThemeContext } from './context'
import { THEMES } from './index'

const THEME_KEY = 'slot.theme'

/**
 * Applies the active theme: stamps data-theme on the document root (CSS
 * palettes key off it), sets the synth's waveform, and persists the choice.
 * Presentation only — the game engine never knows the theme.
 */
const ThemeProvider = ({ children }: { children: React.ReactNode }): React.ReactElement => {
  const [id, setId] = useState<string>(() => localStorage.getItem(THEME_KEY) ?? THEMES[0].id)
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0]

  useEffect(() => {
    document.documentElement.dataset.theme = theme.id
    localStorage.setItem(THEME_KEY, theme.id)
    synth.setVoice(theme.sound)
  }, [theme])

  const cycleTheme = useCallback(() => {
    setId((current) => {
      const index = THEMES.findIndex((t) => t.id === current)
      return THEMES[(index + 1) % THEMES.length].id
    })
  }, [])

  return <ThemeContext.Provider value={{ theme, cycleTheme }}>{children}</ThemeContext.Provider>
}

export default ThemeProvider
