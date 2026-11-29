import { REEL_TICK } from './types'
import type { Theme } from './types'

/** Old-school hacker: green-on-black terminal. Jackpot = the terminal itself (🖥️). */
export const hackerTheme: Theme = {
  id: 'hacker',
  name: 'HACKER.SYS',
  glyphs: {
    T1: '📟',
    T2: '💾',
    T3: '🔑',
    T4: '☕',
    T5: '📡',
    T6: '🖥️',
    T7: '💿',
    T8: '🔒',
    T9: '👾'
  },
  names: {
    T1: 'pager',
    T2: 'floppy disk',
    T3: 'key',
    T4: 'coffee',
    T5: 'satellite',
    T6: 'terminal',
    T7: 'optical disc',
    T8: 'root lock',
    T9: 'exploit'
  },
  // 8-bit: square everything, fast dry ticks, no echo
  sound: {
    wave: 'square',
    transpose: 0,
    scale: [0, 4, 7, 12, 16, 19, 24],
    tick: REEL_TICK,
    stop: { wave: 'square', freq: 420, decay: 0.06 },
    echo: 0
  },
  confetti: ['#33ff66', '#b6ffce', '#2fae57']
}
