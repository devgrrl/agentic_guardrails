import { useEffect, useRef, useState } from 'react'
import type { Phase } from './useSpinOrchestrator'

/** Pause between auto-spins (ms) */
const AUTO_SPIN_DELAY = 900
/** Spins queued when the switch is flipped on */
export const AUTO_SPIN_COUNT = 5

export interface AutoSpin {
  /** Switch position */
  on: boolean
  /** Spins left in the queue; null when disarmed */
  remaining: number | null
  toggle: () => void
}

interface AutoSpinArgs {
  phase: Phase
  canSpin: boolean
  isGameOver: boolean
  spin: () => Promise<void>
}

/**
 * Auto-spin as an armed queue: the switch loads AUTO_SPIN_COUNT spins but
 * nothing happens until the player presses SPIN. Each spin consumes one;
 * the queue empties, the run stops, and the switch releases.
 *
 * Renderer-side pacing only — the engine still guards every spin.
 */
export function useAutoSpin({ phase, canSpin, isGameOver, spin }: AutoSpinArgs): AutoSpin {
  const [remaining, setRemaining] = useState<number | null>(null)
  const spinRef = useRef(spin)
  spinRef.current = spin
  const prevPhase = useRef<Phase>(phase)

  useEffect(() => {
    const previous = prevPhase.current
    prevPhase.current = phase

    // Every spin that starts consumes one from the queue
    if (previous !== 'spinning' && phase === 'spinning') {
      setRemaining((n) => (n === null ? null : n - 1))
      return
    }
    // Returning to idle means a rejected spin or a reset — release the switch
    if (previous !== 'idle' && phase === 'idle') setRemaining(null)
  }, [phase])

  // Continue the run after each reveal
  useEffect((): (() => void) | undefined => {
    if (remaining === null || phase !== 'revealed') return undefined
    if (remaining <= 0 || !canSpin || isGameOver) {
      setRemaining(null)
      return undefined
    }
    const timer = window.setTimeout(() => void spinRef.current(), AUTO_SPIN_DELAY)
    return () => clearTimeout(timer)
  }, [remaining, phase, canSpin, isGameOver])

  const toggle = (): void => setRemaining((n) => (n === null ? AUTO_SPIN_COUNT : null))

  return { on: remaining !== null, remaining, toggle }
}
