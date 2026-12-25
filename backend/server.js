import { app } from './app.js'
import { startDemoSimulator } from './services/cricket/demoSimulator.js'
import { attachMatchWebSocket } from './websocket/matchWebSocket.js'

const port = Number(process.env.PORT || 3000)
const server = app.listen(port, () => {
  console.log('Krikbuzz API listening on port', server.address().port)
  const stopSimulator = startDemoSimulator()
  server.once('close', stopSimulator)
})
attachMatchWebSocket(server)
