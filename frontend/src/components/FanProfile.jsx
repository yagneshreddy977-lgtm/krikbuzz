import React, { useEffect, useState } from 'react'
import { endSession } from '../api/authApi.js'
import { initials } from './CricketDirectory.jsx'

export function FanProfile({ session, onSignOut }) {
  const [tab, setTab] = useState('overview')
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/auth/me/activity', {
      headers: { Authorization: 'Bearer ' + session.token },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
    }).then(response => {
      if (!response.ok) throw Error('Could not load profile activity')
      return response.json()
    }).then(activity => {
      if (!controller.signal.aborted) { setData(activity); setError(false) }
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [session.token, retry])

  async function signOut() {
    setSigningOut(true)
    setSignOutError(false)
    try {
      await endSession()
      onSignOut()
    } catch {
      setSignOutError(true)
      setSigningOut(false)
    }
  }

  const { name, email, role } = session.user
  return <section className="profile-sheet" aria-labelledby="profile-name">
    <div className="profile-heading">
      <span className="avatar avatar-large" aria-hidden="true">{initials(name)}</span>
      <div><h1 id="profile-name">{name}</h1><p>{email}</p></div>
      <button type="button" className="secondary-button" disabled={signingOut} onClick={signOut}>
        {signingOut ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
    {signOutError && <p className="profile-body" role="alert">Could not sign out. Please try again.</p>}
    <dl className="profile-stats">
      {Object.entries({ Predictions: 'picks', 'Correct picks': 'correct', Points: 'points' }).map(([label, field]) =>
        <div key={field}><dt>{label}</dt><dd>{data?.activity[field] ?? '—'}</dd></div>)}
    </dl>
    <div className="profile-tabs" role="group" aria-label="Profile sections">
      <button type="button" aria-pressed={tab === 'overview'} onClick={() => setTab('overview')}>Overview</button>
      <button type="button" aria-pressed={tab === 'predictions'} onClick={() => setTab('predictions')}>Predictions</button>
    </div>
    <div className="profile-body">
      {tab === 'overview' ? <>
        <h2>Account details</h2>
        <p>Role <strong>{role === 'admin' ? 'Administrator' : 'Fan'}</strong></p>
        <a className="text-link" href="#matches">Explore matches ↗</a>
      </> : <>
        <h2>Recent predictions</h2>
        {data?.recent.length === 0 && <p>You haven’t made a prediction yet.</p>}
        {data?.recent.map((entry, index) => <a className="profile-prediction" key={index} href={'#match/' + entry.matchId + '/predictions'}>
          <strong>{entry.teamA} vs {entry.teamB}</strong>
          <span>Innings {entry.innings} · Over {entry.over} · {entry.bucket} runs</span>
          <span>{entry.voided ? 'Voided' : entry.points === null ? 'Pending' : entry.points + ' pts'}</span>
        </a>)}
      </>}
      {!data && !error && <p role="status">Loading activity…</p>}
      {error && <p role="status">Could not load activity. <button onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
    </div>
  </section>
}
