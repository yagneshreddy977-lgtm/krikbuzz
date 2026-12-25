import React, { useEffect, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'
import { ChatModeration } from './ChatModeration.jsx'

export function MatchChat({ matchId, session }) {
  const [open, setOpen] = useState(false)
  return <details className="fan-panel" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Match chat</summary>
    {open && <ChatPanel matchId={matchId} session={session} key={session?.user.id ?? 'guest'} />}
  </details>
}

function ChatPanel({ matchId, session }) {
  const [messages, setMessages] = useState(null)
  const [message, setMessage] = useState('')
  const [refreshError, setRefreshError] = useState(false)
  const [sendError, setSendError] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let timer
    async function update() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5500)])
        const next = await fanRequest(matchId, 'chat', { signal })
        if (controller.signal.aborted) return
        setMessages(next.messages)
        setRefreshError(false)
      } catch {
        if (!controller.signal.aborted) setRefreshError(true)
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(update, 2000)
      }
    }
    void update()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [matchId, refresh])

  async function send(event) {
    event.preventDefault()
    if (busy || !message.trim()) return
    setBusy(true)
    setSendError('')
    try {
      await fanRequest(matchId, 'chat', { token: session.token, body: { message } })
      setMessage('')
      setRefresh(value => value + 1)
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
      <button disabled={busy || !message.trim()}>Send</button>
    </form> : <a href="#account" className="fan-link">Sign in to join the conversation</a>}
    {sendError && <p role="alert">{sendError}</p>}
    {refreshError && <p role="status">Chat connection interrupted. Retrying…</p>}
    {!messages && !refreshError && <p>Loading chat…</p>}
    {messages?.length === 0 && <p>No messages yet.</p>}
    {messages?.length > 0 && <ul className="chat-messages" aria-label="Latest chat messages">
      {messages.map(item => <li key={item.messageId}>
        <span><strong>{item.name}</strong>{' '}
          <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></span>
        <p>{item.body}</p>
      </li>)}
    </ul>}
    {session?.user.role === 'admin' && <ChatModeration matchId={matchId} token={session.token}
      onChange={() => setRefresh(value => value + 1)} revision={refresh} />}
  </div>
}
