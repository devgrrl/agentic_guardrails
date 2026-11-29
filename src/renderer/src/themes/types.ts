import type { SymbolTier } from '../../../shared/types'

/**
 * A theme is pure presentation: it maps abstract symbol tiers to glyphs and
 * styles. The game engine never knows which theme is active.
 *
 * Colors live in CSS: each theme has a `:root[data-theme='<id>']` block in
 * main.css overriding the palette variables.
 */
/**
 * A theme's voice. The synth is generic; these values are what make each
 * machine sound like a different piece of hardware rather than the same
 * beeps at a different pitch.
 */
export interface ThemeSound {
  /** Oscillator waveform for melodic phrases */
  wave: OscillatorType
  /** Semitones to shift the whole voice by */
  transpose: number
  /** Scale degrees in semitones — win runs and the game-over fall use these */
  scale: number[]
  /** The mechanical click train while the reels turn */
  tick: {
    wave: OscillatorType
    /** Pitch of a single click */
    freq: number
    /** How fast it decays — small is a tight tick, larger is a woody knock */
    decay: number
    /** Clicks per second at full reel speed */
    rate: number
    /** 0-1: how much noise transient is mixed in (0 pure tone, 1 woody) */
    noise: number
  }
  /** Thunk when a reel lands */
  stop: { wave: OscillatorType; freq: number; decay: number }
  /** 0-1 delay send, for voices that should ring in a space */
  echo: number
}

/**
 * Every machine uses the same reel mechanism, so they share one click: a soft
 * woody tick rather than a sharp beep. Only the musical voice differs by
 * theme. A theme can still override `tick` if it ever needs its own.
 */
export const REEL_TICK: ThemeSound['tick'] = {
  wave: 'triangle',
  freq: 540,
  decay: 0.045,
  rate: 15,
  noise: 0.75
}

export interface Theme {
  id: string
  name: string
  /** Glyph shown for each tier (T1 most common … T6 jackpot) */
  glyphs: Record<SymbolTier, string>
  /** Screen-reader names for the glyphs */
  names: Record<SymbolTier, string>
  /** How this machine sounds — see ThemeSound */
  sound: ThemeSound
  /** Confetti colors for regular wins (jackpot confetti is always gold) */
  confetti: string[]
}
