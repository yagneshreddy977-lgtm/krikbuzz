export function createMatchChatFeed() {
  let messages = null
  const listeners = new Set()
  return {
    getSnapshot: () => messages,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    update(next) {
      messages = next
      for (const listener of listeners) listener()
    }
  }
}

export function connectMatchSocket({ matchId, since, onBall, onChat, onStatus, onHistoryExpired }) {
  let lastSeq = since
  let delay = 250
  let socket
  let retry
  let handshake
  let stopped = false
  const page = globalThis.document

  function open() {
    if (page?.hidden) return
    const url = new URL('/ws', window.location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.search = new URLSearchParams({ matchId, since: lastSeq })
    const connection = new WebSocket(url)
    socket = connection
    handshake = setTimeout(() => connection.close(), 10_000)
    connection.onmessage = ({ data }) => {
      if (stopped || socket !== connection) return
      let event
      try {
        event = JSON.parse(data)
      } catch {
        connection.close()
        return
      }
      if (event?.type === 'ready') {
        clearTimeout(handshake)
        delay = 250
        onStatus('connected')
        return
      }
      if (event?.matchId !== matchId) return
      if (event.type === 'history_expired' && Number.isSafeInteger(event.seq) && event.seq > lastSeq) {
        lastSeq = event.seq
        onHistoryExpired?.()
        return
      }
      if (event.type === 'chat' && Array.isArray(event.messages)) {
        onChat?.(event.messages)
        return
      }
      if (event.type !== 'ball' || !Number.isSafeInteger(event.seq)) return
      if (event.seq <= lastSeq) return
      if (event.seq !== lastSeq + 1) {
        connection.close()
        return
      }
      onBall(event)
      lastSeq = event.seq
    }
    connection.onclose = () => {
      if (stopped || socket !== connection) return
      clearTimeout(handshake)
      socket = null
      onStatus('unavailable')
      retry = setTimeout(open, delay)
      delay = Math.min(delay * 2, 5000)
    }
  }

  function disconnect() {
    clearTimeout(retry)
    clearTimeout(handshake)
    const connection = socket
    socket = null
    connection?.close()
  }

  function onVisibilityChange() {
    if (page.hidden) disconnect()
    else if (!socket) {
      clearTimeout(retry)
      delay = 250
      open()
    }
  }

  page?.addEventListener('visibilitychange', onVisibilityChange)
  open()
  return () => {
    stopped = true
    page?.removeEventListener('visibilitychange', onVisibilityChange)
    disconnect()
  }
}
