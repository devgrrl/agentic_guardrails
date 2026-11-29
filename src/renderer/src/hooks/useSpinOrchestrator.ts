import { useEffect, useRef, useState } from 'react'
import { SYMBOL_TIERS } from '../../../shared/types'
import type { SpinResult, SymbolTier } from '../../../shared/types'
import { synth } from '../audio/synth'
import type { Burst } from '../components/ParticleBurst'
import type { Game } from './useGame'

/**
 * Staggered reel stop times after the engine result arrives (ms). Generated
 * per reel so a machine with more than three reels stops them all.
 */
export const FIRST_STOP_MS = 900
export const STOP_STEP_MS = 500
export const stopDelays = (reelCount: number): number[] =>
  Array.from({ length: reelCount }, (_, i) => FIRST_STOP_MS + i * STOP_STEP_MS)
/** Settle bounce duration before the result is revealed (ms) */
const SETTLE_MS = 350

export type Phase = 'idle' | 'spinning' | 'revealed'

export interface SpinOrchestrator {
  phase: Phase
  /** Authoritative result of the spin in flight / last revealed */
  result: SpinResult | null
  reelsSpinning: boolean[]
  /** Reel-major grid currently displayed: reels[reel][row] */
  reels: SymbolTier[][]
  burst: Burst | null
  /** Bumped after every reveal/restart so data panels re-fetch */
  dataVersion: number
  spin: () => Promise<void>
  restart: () => Promise<void>
}

/**
 * Drives one spin's presentation timeline against the engine's result:
 * request → reels turn → staggered stops on the engine's symbols → reveal,
 * with the synth cued at each beat. No game logic — every number shown
 * comes from the engine.
 */
export function useSpinOrchestrator(game: Game): SpinOrchestrator {
  // Machine shape comes from the engine; before the first state arrives fall
  // back to a single-reel placeholder rather than assuming three.
  const reelCount = game.state?.reelCount ?? 3
  const rows = game.state?.rows ?? 1

  const [phase, setPhase] = useState<Phase>('idle')
  const [result, setResult] = useState<SpinResult | null>(null)
  const [reelsSpinning, setReelsSpinning] = useState<boolean[]>(() =>
    Array.from({ length: reelCount }, () => false)
  )
  const [reels, setReels] = useState<SymbolTier[][]>(() =>
    Array.from({ length: reelCount }, (_, r) =>
      Array.from({ length: rows }, (_, row) => SYMBOL_TIERS[(r + row) % SYMBOL_TIERS.length])
    )
  )

  // Re-shape when the configured machine changes size
  useEffect(() => {
    setReels((prev) =>
      prev.length === reelCount && prev[0]?.length === rows
        ? prev
        : Array.from({ length: reelCount }, (_, r) =>
            Array.from({ length: rows }, (_, row) => SYMBOL_TIERS[(r + row) % SYMBOL_TIERS.length])
          )
    )
    setReelsSpinning((prev) =>
      prev.length === reelCount ? prev : Array.from({ length: reelCount }, () => false)
    )
  }, [reelCount, rows])
  const [burst, setBurst] = useState<Burst | null>(null)
  const [dataVersion, setDataVersion] = useState(0)
  const timers = useRef<number[]>([])

  useEffect((): (() => void) => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  const spin = async (): Promise<void> => {
    if (phase === 'spinning') return
    game.clearError()
    setPhase('spinning')
    setResult(null)
    setReelsSpinning(Array.from({ length: reelCount }, () => true))
    synth.spinStart()

    let spinResult: SpinResult
    try {
      spinResult = await game.spin()
    } catch {
      // useGame has already reported this on the error line and the message
      // line; here we only need to unwind the reels.
      synth.spinEnd()
      setReelsSpinning(Array.from({ length: reelCount }, () => false))
      setPhase('idle')
      return
    }

    // Ids from earlier spins have already fired; keeping them would grow
    // this array without bound across a long auto-spin run.
    timers.current = []
    setResult(spinResult)
    stopDelays(reelCount).forEach((delay, i) => {
      timers.current.push(
        window.setTimeout(() => {
          synth.reelStop(i)
          setReels((prev) => {
            const next = [...prev]
            next[i] = spinResult.reels[i]
            return next
          })
          setReelsSpinning((prev) => {
            const next = [...prev]
            next[i] = false
            return next
          })
        }, delay)
      )
    })
    timers.current.push(
      window.setTimeout(
        () => {
          setPhase('revealed')
          setDataVersion((v) => v + 1)
          synth.spinEnd()
          if (spinResult.win > 0) {
            // Classified by the engine against its own rule table; matching
            // rule ids here would only work for one configuration.
            const kind = spinResult.kind
            // The melody maps to the combination, not the stake: divide the
            // multiplier back out so a 10x pair is not mistaken for a jackpot
            // and every large stake does not clamp to the same top note.
            synth.win(kind, spinResult.win / spinResult.multiplier)
            setBurst({ id: Date.now(), jackpot: kind === 'jackpot' })
          } else {
            synth.lose()
          }
          if (spinResult.isGameOver) {
            timers.current.push(window.setTimeout(() => synth.gameOver(), 700))
          }
        },
        FIRST_STOP_MS + (reelCount - 1) * STOP_STEP_MS + SETTLE_MS
      )
    )
  }

  const restart = async (): Promise<void> => {
    await game.restart()
    setPhase('idle')
    setResult(null)
    setDataVersion((v) => v + 1)
  }

  return { phase, result, reelsSpinning, reels, burst, dataVersion, spin, restart }
}
