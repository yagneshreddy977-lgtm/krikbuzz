export function connectMatchSocket({ matchId, since, onBall, onStatus }) {
  let lastSeq = since
  let delay = 250
  let socket
  let retry
  let handshake
  let stopped = false

  function open() {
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
      if (event?.type !== 'ball' || event.matchId !== matchId || !Number.isSafeInteger(event.seq)) return
      if (event.seq <= lastSeq) return
      if (event.seq !== lastSeq + 1) {
        connection.close()
        return
      }
      onBall(event)
      lastSeq = event.seq
    }
    connection.onclose = () => {
      clearTimeout(handshake)
      if (stopped) return
      onStatus('unavailable')
      retry = setTimeout(open, delay)
      delay = Math.min(delay * 2, 5000)
    }
  }

  open()
  return () => {
    stopped = true
    clearTimeout(retry)
    clearTimeout(handshake)
    socket?.close()
  }
}
