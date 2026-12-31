import { app } from './app.js'
import { startDemoSimulator } from './services/cricket/demoSimulator.js'
import { startDeliveryRetention } from './services/cricket/deliveryRetention.js'
import { attachMatchWebSocket } from './websocket/matchWebSocket.js'
import { serveFrontend } from './serveFrontend.js'
import { startCommentaryWorker } from './services/ai/commentaryWorker.js'
import { startInningsSummaryWorker } from './services/ai/inningsSummaryWorker.js'
import { connectRedisMatchBus } from './websocket/redisMatchBus.js'

if (process.argv.includes('--serve-web')) serveFrontend(app)
const port = Number(process.env.PORT || 3000)
const matchBus = process.env.REDIS_URL ?
  await connectRedisMatchBus(process.env.REDIS_URL, process.env.REDIS_MATCH_CHANNEL) : null
const server = app.listen({ port, host: process.env.HOST || undefined }, () => {
  console.log('Krikbuzz API listening on port', server.address().port)
  if (process.env.DEMO_SIMULATOR_ENABLED !== 'false') server.once('close', startDemoSimulator())
  server.once('close', startDeliveryRetention())
  server.once('close', startCommentaryWorker())
  server.once('close', startInningsSummaryWorker())
})
attachMatchWebSocket(server, { matchBus })
if (matchBus) server.once('close', matchBus.close)
