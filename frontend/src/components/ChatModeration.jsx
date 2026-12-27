import React, { useEffect, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'

export function ChatModeration({ matchId, token, revision }) {
  const [data, setData] = useState(null)
  const [selection, setSelection] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const selected = data?.messages.find(message => message.messageId === selection)

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5500)])
    fanRequest(matchId, 'chat/moderation', { signal, token }).then(result => {
      if (!controller.signal.aborted) setData(result)
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [matchId, token, revision, refresh])

  async function submit(event) {
    event.preventDefault()
    if (!selected || busy) return
    setBusy(true)
    setError('')
    try {
      await fanRequest(matchId, 'chat/moderation', {
        token, body: { messageId: selection, reason, action: selected.removed ? 'restore' : 'remove' }
      })
      setReason('')
      setRefresh(value => value + 1)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="fan-panel-body">
    <h3>Chat moderation</h3>
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={() => setRefresh(value => value + 1)}>Refresh moderation</button>
    {data?.messages.length > 0 && <form onSubmit={submit}>
      <label>Message <select value={selection} onChange={event => setSelection(event.target.value)} required>
        <option value="">Choose a message</option>
        {data.messages.map(item => <option key={item.messageId} value={item.messageId}>
          {item.removed ? 'Removed · ' : ''}{item.name} · {item.body.slice(0, 60)}
        </option>)}
      </select></label>
      <label>Reason <input value={reason} onChange={event => setReason(event.target.value)} maxLength={160} required /></label>
      <button disabled={busy || !selected || !reason.trim()}>{selected?.removed ? 'Restore message' : 'Remove message'}</button>
    </form>}
    {data?.messages.length === 0 && <p>No messages to review.</p>}
    {data?.actions.length > 0 && <>
      <h3>Moderation log</h3>
      <ul className="chat-messages">{data.actions.map(item => <li key={item.id}>
        <strong>{item.moderator}</strong> · {item.action === 'remove' ? 'Removed' : 'Restored'} message #{item.messageId}
        <p>{item.reason}</p>
      </li>)}</ul>
    </>}
  </div>
}
