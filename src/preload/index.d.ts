import type { GameApi } from '../shared/types'

declare global {
  interface Window {
    api: GameApi
  }
}
