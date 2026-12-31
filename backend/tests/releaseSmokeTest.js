import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

const child = spawn(process.execPath, ['--env-file-if-exists=backend/.env', 'backend/server.js', '--serve-web'], {
  env: { ...process.env, PORT: '0', HOST: '127.0.0.1', DEMO_PACE: 'fast' },
  stdio: ['ignore', 'pipe', 'inherit'],
  windowsHide: true
})
const output = createInterface({ input: child.stdout })
const serverExit = once(child, 'exit')
let socket

function waitForPort() {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('The server did not announce a port')), 8000)
    function cleanup() {
      clearTimeout(timeout)
      output.off('line', readLine)
      child.off('exit', earlyExit)
    }
    function earlyExit() {
      cleanup()
      reject(Error('The server exited during startup'))
    }
    function readLine(line) {
      const match = line.match(/listening on port (\d+)/)
      if (!match) return
      cleanup()
      resolve(Number(match[1]))
    }
    child.once('exit', earlyExit)
    output.on('line', readLine)
  })
}

function firstBall(url) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('The WebSocket did not deliver a ball')), 8000)
    socket = new WebSocket(url)
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data)
      if (message.type !== 'ball') return
      clearTimeout(timeout)
      resolve(message)
    })
    socket.addEventListener('error', () => {
      clearTimeout(timeout)
      reject(Error('The WebSocket could not connect'))
    }, { once: true })
  })
}

try {
  const port = await waitForPort()
  const origin = 'http://127.0.0.1:' + port
  async function get(path) {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(5000) })
    assert.equal(response.status, 200, path)
    return response
  }
  const home = await get('/')
  assert.match(home.headers.get('cache-control'), /no-cache/)
  const html = await home.text()
  const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
  assert.ok(asset, 'The home page references a built JavaScript file')
  assert.match((await get(asset)).headers.get('cache-control'), /immutable/)
  const photos = [...html.matchAll(/rel="preload" as="image" type="image\/webp" href="([^"]+)" media="[^"]+" fetchpriority="high"/g)]
  assert.equal(photos.length, 2, 'The initial HTML advertises both responsive hero variants')
  assert.ok(photos.some(([, photo]) => photo.endsWith('-mobile.webp')))
  assert.ok(photos.some(([, photo]) => photo.endsWith('-wide.webp')))
  for (const [, photo] of photos) assert.match((await get(photo)).headers.get('content-type'), /image\/webp/)
  const missingPage = await fetch(origin + '/missing-match-page', {
    headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(5000)
  })
  assert.equal(missingPage.status, 404)
  assert.match(missingPage.headers.get('content-type'), /text\/html/)
  assert.ok((await missingPage.text()).includes(asset), 'The 404 document loads the built app')
  const missingApi = await fetch(origin + '/api/missing-endpoint', {
    headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(5000)
  })
  assert.equal(missingApi.status, 404)
  assert.deepEqual(await missingApi.json(), { error: 'API route not found.' })
  assert.deepEqual(await (await get('/api/health')).json(), { status: 'ok' })
  assert.deepEqual(await (await get('/api/ready')).json(), { status: 'ok' })

  const deliveryPath = '/api/matches/demo/balls?since=0'
  const lastSequence = async () => (await (await get(deliveryPath)).json()).balls.at(-1)?.seq ?? 0
  const idleSequence = await lastSequence()
  await new Promise(resolve => setTimeout(resolve, 2800))
  await get('/api/health')
  assert.equal(await lastSequence(), idleSequence, 'Health checks should leave the idle match paused')

  const { matches } = await (await get('/api/matches')).json()
  assert.ok(matches.filter(match => match.simulated).length >= 5)
  const { teams } = await (await get('/api/directory')).json()
  assert.ok(teams.some(team => team.id === 'england' && team.players.length === 11))
  const demo = matches.find(match => match.id === 'demo')
  assert.ok(demo)
  for (const path of ['scorecard', 'overs', 'history', 'predictions', 'leaderboard', 'chat']) {
    await get('/api/matches/demo/' + path)
  }
  const ball = await firstBall('ws://127.0.0.1:' + port + '/ws?matchId=demo&since=' + demo.lastSeq)
  assert.equal(ball.seq, demo.lastSeq + 1)
  assert.ok(ball.scoreAfter)
  console.log('Built site, database readiness, fan endpoints and a live WebSocket delivery passed on one origin')
} finally {
  socket?.close()
  output.close()
  child.kill()
  await serverExit
}
