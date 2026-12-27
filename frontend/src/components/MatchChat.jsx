import React, { useState, useSyncExternalStore } from 'react'
import { fanRequest } from '../api/fanApi.js'
import { ChatModeration } from './ChatModeration.jsx'

export function MatchChat({ matchId, session, chatFeed, connection }) {
  return <section className="fan-panel" aria-label="Match chat">
    <ChatPanel matchId={matchId} session={session} chatFeed={chatFeed} connection={connection}
      key={session?.user.id ?? 'guest'} />
  </section>
}

function ChatPanel({ matchId, session, chatFeed, connection }) {
  const messages = useSyncExternalStore(chatFeed.subscribe, chatFeed.getSnapshot)
  const [message, setMessage] = useState('')
  const [sendError, setSendError] = useState('')
  const [busy, setBusy] = useState(false)
  const reconnecting = connection === 'unavailable'

  async function send(event) {
    event.preventDefault()
    if (busy || !message.trim()) return
    setBusy(true)
    setSendError('')
    try {
      await fanRequest(matchId, 'chat', {
        token: session.token, body: { text: message }, signal: AbortSignal.timeout(8500)
      })
      setMessage('')
    } catch (failure) {
      setSendError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="fan-panel-body">
    {session ? <form className="chat-form" onSubmit={send}>
      <label>Message <input value={message} onChange={event => setMessage(event.target.value)}
        maxLength={280} required readOnly={busy} /></label>
      <button disabled={busy || !message.trim()}>{busy ? 'Checking…' : 'Send'}</button>
    </form> : <a href={'#account/' + matchId + '/chat'} className="fan-link">Sign in to join the conversation</a>}
    {sendError && <p role="alert">{sendError}</p>}
    {reconnecting && <p role="status">Chat connection interrupted. Reconnecting…</p>}
    {!messages && !reconnecting && <p role="status">Loading chat…</p>}
    {messages?.length === 0 && <p role="status">No messages yet.</p>}
    <ul className="chat-messages" role="list" aria-label="Latest chat messages" aria-live="polite" aria-relevant="additions">
      {messages?.map(item => <li key={item.messageId}>
        <span><strong>{item.name}</strong>{' '}
          <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></span>
        <p>{item.body}</p>
      </li>)}
    </ul>
    {session?.user.role === 'admin' && <ChatModeration matchId={matchId} token={session.token} revision={messages} />}
  </div>
}
