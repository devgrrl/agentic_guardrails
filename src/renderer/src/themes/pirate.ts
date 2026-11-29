import { REEL_TICK } from './types'
import type { Theme } from './types'

/** Night sea and lantern gold. Warm metallic symbols; jackpot = treasure (💰). */
export const pirateTheme: Theme = {
  id: 'pirate',
  name: 'JOLLY.ROGER',
  glyphs: {
    T1: '🪙',
    T2: '🦜',
    T3: '🗝️',
    T4: '⚔️',
    T5: '🏴‍☠️',
    T6: '💰',
    T7: '🧭',
    T8: '🗺️',
    T9: '⚓'
  },
  names: {
    T1: 'coin',
    T2: 'parrot',
    T3: 'old key',
    T4: 'crossed swords',
    T5: 'jolly roger',
    T6: 'treasure',
    T7: 'compass',
    T8: 'treasure map',
    T9: 'anchor'
  },
  // Wooden machine: slow knocking ratchet, dorian shanty, a little room
  sound: {
    wave: 'triangle',
    transpose: -5,
    scale: [0, 3, 5, 7, 10, 12, 15],
    tick: REEL_TICK,
    stop: { wave: 'triangle', freq: 190, decay: 0.14 },
    echo: 0.18
  },
  confetti: ['#ffc257', '#fff3d6', '#00968c']
}
