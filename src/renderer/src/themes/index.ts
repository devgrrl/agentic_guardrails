import { hackerTheme } from './hacker'
import { pirateTheme } from './pirate'
import { spaceTheme } from './space'
import type { Theme } from './types'

/** Picker cycles in this order; the first entry is the default */
export const THEMES: Theme[] = [hackerTheme, pirateTheme, spaceTheme]
