import Redis from 'ioredis'

export async function connectRedisMatchBus(url, channel = 'krikbuzz:match-updates:v1') {
  if (!URL.canParse(url) || !['redis:', 'rediss:'].includes(new URL(url).protocol)) {
    throw Error('Set REDIS_URL to a Redis connection URL')
  }
  const publisher = new Redis(url, {
    lazyConnect: true, connectTimeout: 2000, commandTimeout: 2000,
    enableOfflineQueue: false, autoResendUnfulfilledCommands: false
  })
  const subscriber = publisher.duplicate({ enableOfflineQueue: true })
  for (const [role, client] of [['publisher', publisher], ['subscriber', subscriber]]) {
    let reported = false
    client.on('error', () => {
      if (!reported) console.warn(`Redis match ${role} unavailable`)
      reported = true
    })
    client.on('ready', () => { reported = false })
  }

  function close() {
    subscriber.disconnect()
    publisher.disconnect()
  }

  try {
    await Promise.all([publisher.connect(), subscriber.connect()])
    await subscriber.subscribe(channel)
  } catch {
    close()
    throw Error('Could not connect the Redis match bus')
  }

  return {
    publish(event) {
      // Committed deliveries are recoverable from PostgreSQL if Redis is unavailable.
      void publisher.publish(channel, JSON.stringify(event)).catch(() => {})
    },
    onMessage(listener) {
      function receive(_channel, message) {
        let event
        try { event = JSON.parse(message) } catch { return }
        if (typeof event?.matchId !== 'string') return
        if (event.type === 'chat' || (event.type === 'ball' && Number.isSafeInteger(event.seq) && event.seq > 0)) {
          listener(event)
        }
      }
      subscriber.on('message', receive)
      return () => subscriber.off('message', receive)
    },
    close
  }
}
