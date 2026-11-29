import { useEffect } from 'react'
import ErrorBar from './components/ErrorBar'
import NameEntry from './components/NameEntry'
import SlotMachine from './components/SlotMachine'
import { useGame } from './hooks/useGame'
import { reportError } from './lib/errors'
import ThemeProvider from './themes/ThemeProvider'

function App(): React.ReactElement {
  const game = useGame()

  // Failures raised in the main process have no other route to the player
  useEffect(() => window.api.onMainAlert((alert) => reportError(alert.message, alert.detail)), [])

  return (
    <ThemeProvider>
      <div className={game.state ? 'app app--game' : 'app app--boot'}>
        {game.state ? (
          <SlotMachine game={game} />
        ) : (
          <NameEntry error={game.error} onStart={game.start} />
        )}
      </div>
      <ErrorBar />
    </ThemeProvider>
  )
}

export default App
