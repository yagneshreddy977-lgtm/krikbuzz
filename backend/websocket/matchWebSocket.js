import { WebSocket, WebSocketServer } from 'ws'
import { ballChanges } from './ballChanges.js'
import { chatChanges } from './chatChanges.js'

const checkInterval = 150
const redisCheckInterval = 400
const chatCheckInterval = 5000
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

async function getPrunedThrough(matchId) {
  const repository = await import('../db/matchRepository.js')
  return repository.getPrunedThrough(matchId)
}

async function readChatMessages(matchId) {
  const repository = await import('../db/chatRepository.js')
  return repository.readChat(matchId)
}

export function attachMatchWebSocket(server, {
  getSequence = getMatchSequence, readBatch = readBallBatch, readChat = readChatMessages,
  getExpiredSequence = getPrunedThrough, matchBus = null, onViewerConnected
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
      room = {
        matchId, tail: null, pumping: false, needsRead: false, clients: new Set(),
        chatSnapshot: null, chatDirty: false, chatPumping: false
      }
      room.ready = getSequence(matchId).then(seq => { room.tail = seq })
      rooms.set(matchId, room)
    }
    const peer = { ws, seq: since, live: false, alive: true }
    room.clients.add(peer)
    ws.on('pong', () => { peer.alive = true })
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      peer.disconnectViewer?.()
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
        if (balls[0]?.seq !== peer.seq + 1) {
          const expired = await getExpiredSequence(matchId)
          if (expired <= peer.seq) return ws.close(1011, 'Delivery history unavailable')
          if (!skipExpired(peer, matchId, expired)) return
          advanceExpiredTail(room, expired)
          continue
        }
        for (const ball of balls) {
          if (!sendBall(peer, ball, JSON.stringify(ball))) return
        }
      }
      if (!send(peer, JSON.stringify({ type: 'ready', seq: peer.seq }))) return
      peer.live = true
      peer.disconnectViewer = onViewerConnected?.()
      if (room.chatSnapshot) sendChat(peer, room.chatSnapshot)
      if (!room.chatSnapshot && !room.chatPumping) chatChanged(matchId)
    } catch {
      ws.close(1011, 'Match temporarily unavailable')
    }
  }

  function publishChatChange(matchId) {
    chatChanged(matchId)
    matchBus?.publish({ type: 'chat', matchId })
  }

  function sendChat(peer, snapshot) {
    if (peer.chatSnapshot === snapshot) return
    if (send(peer, snapshot)) peer.chatSnapshot = snapshot
  }

  function chatChanged(matchId) {
    const room = rooms.get(matchId)
    if (!room || !readChat) return
    room.chatDirty = true
    void fanOutChat(room)
  }

  async function fanOutChat(room) {
    if (!room.chatDirty || room.chatPumping || ![...room.clients].some(peer => peer.live)) return
    room.chatDirty = false
    room.chatPumping = true
    try {
      // One public snapshot per room also reconciles moderated messages and reconnects.
      const messages = await readChat(room.matchId)
      if (!messages) return
      room.chatSnapshot = JSON.stringify({ type: 'chat', matchId: room.matchId, messages })
      for (const peer of room.clients) {
        if (peer.live) sendChat(peer, room.chatSnapshot)
      }
    } catch {
      // Retry a failed chat read on the next tick without interrupting scores.
      room.chatDirty = true
    } finally {
      room.chatPumping = false
    }
  }

  function forward(room, ball) {
    if (ball.seq <= room.tail) return
    if (ball.seq !== room.tail + 1) throw Error('Noncontiguous deliveries')
    const message = JSON.stringify(ball)
    room.tail = ball.seq
    for (const peer of room.clients) {
      if (peer.live && ball.seq > peer.seq) sendBall(peer, ball, message)
    }
  }

  function receiveBall(ball) {
    const room = rooms.get(ball.matchId)
    if (!room || room.tail === null || ball.seq <= room.tail) return
    if (ball.seq === room.tail + 1) forward(room, ball)
    else readMissingBalls(room)
  }

  function publishBall(ball) {
    receiveBall(ball)
    matchBus?.publish(ball)
  }

  function readMissingBalls(room) {
    if (room.tail === null) return
    room.needsRead = true
    if (!room.pumping) void fanOut(room)
  }

  async function fanOut(room) {
    room.pumping = true
    try {
      // All live viewers of a match share the same reconciliation read.
      while (room.needsRead && room.clients.size) {
        room.needsRead = false
        const balls = await readBatch(room.matchId, room.tail, Number.MAX_SAFE_INTEGER)
        if (balls.length && balls[0].seq > room.tail + 1) {
          const expired = await getExpiredSequence(room.matchId)
          if (expired > room.tail) {
            advanceExpiredTail(room, expired)
            room.needsRead = true
            continue
          }
        }
        for (const ball of balls) forward(room, ball)
        // Continue until caught up if PostgreSQL returned a batch.
        if (balls.length) room.needsRead = true
      }
    } catch {
      for (const peer of room.clients) peer.ws.close(1011, 'Match temporarily unavailable')
    } finally {
      room.pumping = false
    }
  }

  function advanceExpiredTail(room, expired) {
    room.tail = Math.max(room.tail, expired)
    for (const peer of room.clients) {
      if (peer.live && peer.seq < expired) skipExpired(peer, room.matchId, expired)
    }
  }

  const reconciliation = setInterval(() => {
    for (const room of rooms.values()) {
      readMissingBalls(room)
      void fanOutChat(room)
    }
  }, matchBus ? redisCheckInterval : checkInterval)
  const chatReconciliation = matchBus && setInterval(() => {
    for (const matchId of rooms.keys()) chatChanged(matchId)
  }, chatCheckInterval)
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
    clearInterval(reconciliation)
    clearInterval(chatReconciliation)
    clearInterval(heartbeat)
    ballChanges.off('ball', publishBall)
    chatChanges.off('change', publishChatChange)
    unsubscribe?.()
    server.off('upgrade', upgrade)
    for (const ws of hub.clients) ws.terminate()
    hub.close()
  }

  const unsubscribe = matchBus?.onMessage(event => {
    if (event.type === 'ball') receiveBall(event)
    else if (event.type === 'chat') chatChanged(event.matchId)
  })
  server.on('upgrade', upgrade)
  ballChanges.on('ball', publishBall)
  chatChanges.on('change', publishChatChange)
  server.once('close', close)
  return close
}

function skipExpired(peer, matchId, seq) {
  if (!send(peer, JSON.stringify({ type: 'history_expired', matchId, seq }))) return false
  peer.seq = seq
  return true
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
  if (ball.seq !== peer.seq + 1) {
    peer.live = false
    peer.ws.close(1011, 'Delivery history unavailable')
    return false
  }
  if (!send(peer, message)) return false
  peer.seq = ball.seq
  return true
}
