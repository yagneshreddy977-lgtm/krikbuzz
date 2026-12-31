import assert from 'node:assert/strict'
import test from 'node:test'
import { connectMatchSocket, createMatchChatFeed } from '../src/api/matchSocket.js'

test('reconnect with the last applied sequence and ignore duplicate or skipped events', { timeout: 3000 }, async t => {
  const pending = [Promise.withResolvers(), Promise.withResolvers(), Promise.withResolvers()]
  let connections = 0
  class TestSocket {
    constructor(url) {
      this.url = url
      pending[connections++].resolve(this)
    }
    receive(event) {
      this.onmessage({ data: JSON.stringify(event) })
    }
    close() {
      this.onclose()
    }
  }
  const originalSocket = globalThis.WebSocket
  globalThis.WebSocket = TestSocket
  globalThis.window = { location: { href: 'https://example.com/' } }
  const seen = []
  const statuses = []
  let refreshes = 0
  const chatFeed = createMatchChatFeed()
  const chat = []
  const unsubscribe = chatFeed.subscribe(() => chat.push(chatFeed.getSnapshot()))
  const stop = connectMatchSocket({
    matchId: 'demo', since: 10,
    onHistoryExpired: () => { refreshes++ },
    onBall: ball => seen.push(ball.seq), onChat: chatFeed.update, onStatus: status => statuses.push(status)
  })
  t.after(() => {
    unsubscribe()
    stop()
    globalThis.WebSocket = originalSocket
    delete globalThis.window
  })
  const ball = seq => ({ type: 'ball', matchId: 'demo', seq })

  const first = await pending[0].promise
  assert.equal(first.url.href, 'wss://example.com/ws?matchId=demo&since=10')
  first.receive({ type: 'ready' })
  first.receive({ type: 'chat', matchId: 'other', messages: [{ messageId: '20' }] })
  first.receive({ type: 'chat', matchId: 'demo', messages: [{ messageId: '21' }] })
  first.receive(ball(11))
  first.close()

  const second = await pending[1].promise
  assert.equal(second.url.searchParams.get('since'), '11')
  second.receive(ball(11))
  second.receive(ball(12))
  second.receive(ball(14))

  const third = await pending[2].promise
  assert.equal(third.url.searchParams.get('since'), '12')
  third.receive(ball(13))
  third.receive(ball(14))
  third.receive({ type: 'ready' })
  third.receive({ type: 'chat', matchId: 'demo', messages: [{ messageId: '22' }, { messageId: '21' }] })
  third.receive({ type: 'history_expired', matchId: 'other', seq: 30 })
  third.receive({ type: 'history_expired', matchId: 'demo', seq: 20 })
  third.receive({ type: 'history_expired', matchId: 'demo', seq: 20 })
  third.receive(ball(21))
  assert.equal(refreshes, 1)
  assert.deepEqual(seen, [11, 12, 13, 14, 21])
  assert.deepEqual(statuses, ['connected', 'unavailable', 'unavailable', 'connected'])
  assert.deepEqual(chat, [[{ messageId: '21' }], [{ messageId: '22' }, { messageId: '21' }]])
})

test('a hidden page disconnects and resumes with its previous delivery cursor', t => {
  const connections = []
  class TestSocket {
    constructor(url) {
      this.url = url
      connections.push(this)
    }
    close() {
      this.closed = true
      this.onclose()
    }
  }
  const page = new EventTarget()
  page.hidden = false
  const originalSocket = globalThis.WebSocket
  globalThis.WebSocket = TestSocket
  globalThis.window = { location: { href: 'https://example.com/' } }
  globalThis.document = page
  const stop = connectMatchSocket({ matchId: 'demo', since: 10, onBall() {}, onStatus() {} })
  t.after(() => {
    stop()
    globalThis.WebSocket = originalSocket
    delete globalThis.window
    delete globalThis.document
  })
  connections[0].onmessage({ data: JSON.stringify({ type: 'ball', matchId: 'demo', seq: 11 }) })
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  assert.equal(connections[0].closed, true)
  assert.equal(connections.length, 1)
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  assert.equal(connections[1].url.searchParams.get('since'), '11')
})
