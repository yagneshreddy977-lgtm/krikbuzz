import React, { useEffect, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'
import '../styles/fanFeatures.css'

const choices = [
  { value: '0-5', label: '0–5' },
  { value: '6-10', label: '6–10' },
  { value: '11+', label: '11+' }
]

export function OverPredictions({ match, session }) {
  return <PredictionPanel match={match} session={session} key={session?.user.id ?? 'guest'} />
}

function PredictionPanel({ match, session }) {
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState(null)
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
      if (controller.signal.aborted) return
      setData({ ...status, ...leaders, ...mine })
      setLoadError(false)
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError(true)
    })
    return () => controller.abort()
  }, [id, lastSeq, token, refresh])

  const upcoming = data?.window
  const key = upcoming && [upcoming.cycle, upcoming.innings, upcoming.over].join(':')
  const choice = key && draft?.key === key ? draft.bucket : null
  const entry = upcoming && data.predictions.find(item =>
    item.cycle === upcoming.cycle && item.innings === upcoming.innings && item.over === upcoming.over)
  const latest = data?.predictions.find(item => item.voided || item.points !== null)

  async function submit(event) {
    event.preventDefault()
    if (!token || !choice || !upcoming || busy || entry) return
    setBusy(true)
    setSubmitError('')
    try {
      const { prediction } = await fanRequest(id, 'predictions', { token, body: { ...upcoming, bucket: choice } })
      setData(current => ({
        ...current,
        predictions: [{ ...prediction, points: null, voided: false }, ...current.predictions]
      }))
    } catch (failure) {
      setSubmitError(failure.message)
    } finally {
      setBusy(false)
      setRefresh(value => value + 1)
    }
  }

  return <div className="prediction-grid">
    <section className="fan-panel" aria-label="Predict the upcoming over">
      <div className="fan-panel-body">
        <h3>{upcoming ? `Innings ${upcoming.innings} · Over ${upcoming.over}` : 'Upcoming over'}</h3>
        {!data && !loadError && <p role="status">Loading predictions…</p>}
        {loadError && <p role="status">Could not refresh predictions. Trying again on the next delivery.</p>}
        {submitError && <p role="alert">{submitError}</p>}
        {data && !upcoming && <p>Waiting for the next prediction window.</p>}
        {upcoming && <form onSubmit={submit}>
          <fieldset className="prediction-fieldset" disabled={!session || busy || Boolean(entry)}>
            <legend>Total runs in the over</legend>
            <div className="prediction-choices">
              {choices.map(option => <label className="prediction-choice" key={option.value}>
                <input type="radio" name="runs-range" value={option.value}
                  checked={(entry?.bucket ?? choice) === option.value}
                  onChange={() => { setDraft({ key, bucket: option.value }); setSubmitError('') }} />
                <strong>{option.label}</strong><span>runs</span>
              </label>)}
            </div>
          </fieldset>
          {session && !entry && <button className="prediction-submit" disabled={!choice || busy}>
            {busy ? 'Saving…' : 'Confirm prediction'}
          </button>}
        </form>}
        {!session && <a href="#account/predictions" className="primary-action prediction-submit">Sign in to predict <span aria-hidden="true">↗</span></a>}
        {entry && <p className="prediction-saved" role="status">Prediction saved · {entry.bucket} runs</p>}
        {latest && <p>{latest.voided ? 'Your last prediction was voided because the over did not start.' :
          `Your last result earned ${latest.points} points. The over had ${latest.settledRuns} runs.`}</p>}
      </div>
    </section>
    <section className="fan-panel" aria-label="Prediction rankings">
      <div className="fan-panel-body">
        <h3>Match leaderboard</h3>
        <p>Earn 10 points for the correct range and 3 for an adjacent range.</p>
        {data?.leaderboard.length > 0 ? <ol className="fan-leaderboard">
          {data.leaderboard.map(fan => <li key={fan.userId}>
            <span>{fan.name}{fan.userId === session?.user.id && ' · You'}</span><strong>{fan.points} pts</strong>
          </li>)}
        </ol> : data && <p className="leaderboard-empty">Rankings appear after the first prediction is scored.</p>}
      </div>
    </section>
  </div>
}
