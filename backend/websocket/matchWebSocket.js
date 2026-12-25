import { WebSocket, WebSocketServer } from 'ws'

const checkInterval = 150
const heartbeatInterval = 25_000
const bufferLimit = 1024 * 1024

async function getMatchSequence(matchId) {
  const repository = await import('../db/matchRepository.js')
  return repository.getMatchSequence(matchId)
}

async function readBallBatch(matchId, since, through) {
  const repository = await import('../db/matchRepository.js')
  return repository.readBallBatch(matchId, since, through)
}

export function attachMatchWebSocket(server, {
  getSequence = getMatchSequence, readBatch = readBallBatch
} = {}) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 1024 })
  const rooms = new Map()

  function upgrade(request, socket, head) {
    let url
    try {
      url = new URL(request.url, 'http://localhost')
    } catch {
      return rejectUpgrade(socket, 400, 'Bad Request')
    }
    const params = url.searchParams
    const matchId = params.get('matchId')
    const since = params.get('since') ?? '0'
    if (url.pathname !== '/ws') return rejectUpgrade(socket, 404, 'Not Found')
    if (!matchId || matchId.length > 128 || params.getAll('matchId').length !== 1
      || params.getAll('since').length > 1 || !/^\d+$/.test(since) || !Number.isSafeInteger(Number(since))) {
      return rejectUpgrade(socket, 400, 'Bad Request')
    }
    hub.handleUpgrade(request, socket, head, ws => void join(ws, matchId, Number(since)))
  }

  async function join(ws, matchId, since) {
    let room = rooms.get(matchId)
    const existingRoom = Boolean(room)
    if (!room) {
      room = { matchId, tail: null, pumping: false, clients: new Set() }
      room.ready = getSequence(matchId).then(seq => { room.tail = seq })
      rooms.set(matchId, room)
    }
    const peer = { ws, seq: since, live: false, alive: true }
    room.clients.add(peer)
    ws.on('pong', () => { peer.alive = true })
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      room.clients.delete(peer)
      if (!room.clients.size) rooms.delete(matchId)
    })

    try {
      await room.ready
      if (room.tail === null) return ws.close(1008, 'Match not found')
      const snapshot = existingRoom ? await getSequence(matchId) : room.tail
      if (snapshot === null) return ws.close(1008, 'Match not found')
      // Recheck the tail after each batch. The switch to live needs no await.
      while (ws.readyState === WebSocket.OPEN && peer.seq < Math.max(snapshot, room.tail)) {
        const balls = await readBatch(matchId, peer.seq, Math.max(snapshot, room.tail))
        if (!balls.length) return ws.close(1011, 'Delivery history unavailable')
        for (const ball of balls) {
          if (!sendBall(peer, ball, JSON.stringify(ball))) return
        }
      }
      if (send(peer, JSON.stringify({ type: 'ready', seq: peer.seq }))) peer.live = true
    } catch {
      ws.close(1011, 'Match temporarily unavailable')
    }
  }

  async function fanOut(room) {
    if (room.pumping || room.tail === null || ![...room.clients].some(peer => peer.live)) return
    room.pumping = true
    try {
      // All live viewers of a match share this database read.
      const balls = await readBatch(room.matchId, room.tail, Number.MAX_SAFE_INTEGER)
      for (const ball of balls) {
        const message = JSON.stringify(ball)
        room.tail = ball.seq
        for (const peer of room.clients) {
          if (peer.live && ball.seq > peer.seq) sendBall(peer, ball, message)
        }
      }
    } catch {
      for (const peer of room.clients) peer.ws.close(1011, 'Match temporarily unavailable')
    } finally {
      room.pumping = false
    }
  }

  const publisher = setInterval(() => {
    for (const room of rooms.values()) void fanOut(room)
  }, checkInterval)
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const peer of room.clients) {
        if (!peer.alive) peer.ws.terminate()
        else if (peer.ws.readyState === WebSocket.OPEN) {
          peer.alive = false
          peer.ws.ping()
        }
      }
    }
  }, heartbeatInterval)

  function close() {
    server.off('close', close)
    clearInterval(publisher)
    clearInterval(heartbeat)
    server.off('upgrade', upgrade)
    for (const ws of hub.clients) ws.terminate()
    hub.close()
  }

  server.on('upgrade', upgrade)
  server.once('close', close)
  return close
}

function rejectUpgrade(socket, code, reason) {
  socket.end(`HTTP/1.1 ${code} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
}

function send(peer, message) {
  if (peer.ws.readyState !== WebSocket.OPEN) return false
  if (peer.ws.bufferedAmount > bufferLimit) {
    peer.live = false
    peer.ws.close(1013, 'Client too slow')
    return false
  }
  peer.ws.send(message)
  return true
}

function sendBall(peer, ball, message) {
  if (!send(peer, message)) return false
  peer.seq = ball.seq
  return true
}
