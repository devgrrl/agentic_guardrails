import { REEL_TICK } from './types'
import type { Theme } from './types'

/** Deep space: cyan and nebula magenta. Jackpot = rocket (🚀). */
export const spaceTheme: Theme = {
  id: 'space',
  name: 'DEEP.FIELD',
  glyphs: {
    T1: '🪐',
    T2: '☄️',
    T3: '🛸',
    T4: '👽',
    T5: '🌌',
    T6: '🚀',
    T7: '🌟',
    T8: '🌍',
    T9: '🌠'
  },
  names: {
    T1: 'planet',
    T2: 'comet',
    T3: 'flying saucer',
    T4: 'alien',
    T5: 'galaxy',
    T6: 'rocket',
    T7: 'bright star',
    T8: 'home world',
    T9: 'shooting star'
  },
  // Instrument bleeps: fast clean pings, open fifths, long tail
  sound: {
    wave: 'sine',
    transpose: 7,
    scale: [0, 7, 12, 19, 24, 31, 36],
    tick: REEL_TICK,
    stop: { wave: 'sine', freq: 880, decay: 0.18 },
    echo: 0.42
  },
  confetti: ['#6fe3ff', '#d6f6ff', '#b48cff']
}
