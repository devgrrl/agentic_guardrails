import { createContext, useContext } from 'react'
import type { Theme } from './types'

export interface ThemeContextValue {
  theme: Theme
  cycleTheme: () => void
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used within a ThemeProvider')
  return value
}
