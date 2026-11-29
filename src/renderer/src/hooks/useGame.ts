import { useCallback, useState } from 'react'
import { messageOf, reportError } from '../lib/errors'
import type { GameState, SpinResult } from '../../../shared/types'

export interface Game {
  state: GameState | null
  error: string | null
  start: (playerName: string) => Promise<void>
  /** Requests an authoritative spin result from the engine. Throws on rejection. */
  spin: () => Promise<SpinResult>
  restart: () => Promise<void>
  insertCredits: () => Promise<void>
  /** Choose a stake multiplier; the engine rejects one the balance can't cover */
  setBet: (multiplier: number) => Promise<void>
  /** Choose how many paylines to play; each one costs a base stake */
  setLines: (lines: number) => Promise<void>
  /** Switch machines; the engine starts a fresh session */
  setConfiguration: (id: string) => Promise<void>
  /** End the session and return to name entry (switch player) */
  exit: () => Promise<void>
  clearError: () => void
}

/**
 * Thin client for the authoritative game engine in the main process.
 * Mirrors the engine's state — no payout, balance, or randomness logic here.
 */
export function useGame(): Game {
  const [state, setState] = useState<GameState | null>(null)
  const [error, setError] = useState<string | null>(null)

  const start = useCallback(async (playerName: string): Promise<void> => {
    try {
      setState(await window.api.newGame(playerName))
      setError(null)
    } catch (err) {
      setError(messageOf(err))
      reportError('Could not start the game', err)
    }
  }, [])

  const spin = useCallback(async (): Promise<SpinResult> => {
    try {
      const { result, state } = await window.api.spin()
      // Replace the state wholesale rather than patching fields onto the old
      // one: the engine may also have dropped the stake, and re-deriving any
      // of this in the renderer is what this architecture is avoiding.
      setState(state)
      return result
    } catch (err) {
      setError(messageOf(err))
      reportError('The spin was rejected', err)
      throw err
    }
  }, [])

  const restart = useCallback(async (): Promise<void> => {
    try {
      setState(await window.api.restart())
      setError(null)
    } catch (err) {
      setError(messageOf(err))
      reportError('Could not start a new game', err)
    }
  }, [])

  const insertCredits = useCallback(async (): Promise<void> => {
    try {
      setState(await window.api.insertCredits())
      setError(null)
    } catch (err) {
      setError(messageOf(err))
      reportError('Could not add credits', err)
    }
  }, [])

  const setBet = useCallback(async (multiplier: number): Promise<void> => {
    try {
      setState(await window.api.setBet(multiplier))
      setError(null)
    } catch (err) {
      setError(messageOf(err))
      reportError('Could not change the bet', err)
    }
  }, [])

  const setLines = useCallback(async (lines: number): Promise<void> => {
    try {
      setState(await window.api.setLines(lines))
      setError(null)
    } catch (err) {
      setError(messageOf(err))
      reportError('Could not change the lines played', err)
    }
  }, [])

  const setConfiguration = useCallback(async (id: string): Promise<void> => {
    try {
      setState(await window.api.setConfiguration(id))
      setError(null)
    } catch (err) {
      setError(messageOf(err))
      reportError('Could not switch machines', err)
    }
  }, [])

  const exit = useCallback(async (): Promise<void> => {
    try {
      await window.api.endSession()
    } catch (err) {
      // Best-effort: the player is leaving, and the next newGame() closes any
      // session left open. Reported so a failing close isn't invisible.
      reportError('Could not close the session cleanly', err)
    }
    setState(null)
    setError(null)
  }, [])

  const clearError = useCallback(() => setError(null), [])

  return {
    state,
    error,
    start,
    spin,
    restart,
    insertCredits,
    setBet,
    setLines,
    setConfiguration,
    exit,
    clearError
  }
}
