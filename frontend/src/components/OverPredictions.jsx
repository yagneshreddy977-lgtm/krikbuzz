import React, { useEffect, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'
import '../styles/fanFeatures.css'

export function OverPredictions({ match, session }) {
  const [open, setOpen] = useState(false)
  return <details className="fan-panel" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Over predictions and leaderboard</summary>
    {open && <PredictionPanel match={match} session={session} key={session?.user.id ?? 'guest'} />}
  </details>
}

function PredictionPanel({ match, session }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const token = session?.token
  const { id, lastSeq } = match

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6000)])
    Promise.all([
      fanRequest(id, 'predictions', { signal }),
      fanRequest(id, 'leaderboard', { signal }),
      token ? fanRequest(id, 'predictions/mine', { signal, token }) : { predictions: [] }
    ]).then(([status, leaders, mine]) => {
      if (!controller.signal.aborted) setData({ ...status, ...leaders, ...mine })
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not refresh predictions. Trying again on the next delivery.')
    })
    return () => controller.abort()
  }, [id, lastSeq, token, refresh])

  async function submit(bucket) {
    setBusy(true)
    setError('')
    try {
      await fanRequest(id, 'predictions', { token, body: { ...data.window, bucket } })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
      setRefresh(value => value + 1)
    }
  }

  const window = data?.window
  const entry = window && data.predictions.find(item =>
    item.cycle === window.cycle && item.innings === window.innings && item.over === window.over)
  const latest = data?.predictions.find(item => item.voided || item.points !== null)
  return <div className="fan-panel-body">
    {!data && !error && <p>Loading predictions…</p>}
    {error && <p role="status">{error}</p>}
    {data && <>
      {window ? <h2>Predict innings {window.innings}, over {window.over}</h2> : <p>Waiting for the next prediction window.</p>}
      {!session && <a href="#account" className="fan-link">Sign in to predict</a>}
      {session && entry && <p>Your pick for this over is <strong>{entry.bucket} runs</strong>.</p>}
      {session && window && !entry && <div className="fan-actions">
        {['0-5', '6-10', '11+'].map(bucket => <button key={bucket} disabled={busy} onClick={() => submit(bucket)}>{bucket} runs</button>)}
      </div>}
      {latest && <p>{latest.voided ? 'Your latest completed pick was voided because the over did not start.' :
        `Your latest result earned ${latest.points} points. The over had ${latest.settledRuns} runs.`}</p>}
      <h3>Match leaderboard</h3>
      {data.leaderboard.length ? <ol className="fan-leaderboard">
        {data.leaderboard.map(fan => <li key={fan.userId}><span>{fan.name}</span><strong>{fan.points} pts</strong></li>)}
      </ol> : <p>Rankings appear after the first prediction is scored.</p>}
    </>}
  </div>
}
