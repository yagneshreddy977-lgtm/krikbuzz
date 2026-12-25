import React, { useState } from 'react'

export function Account() {
  const [signup, setSignup] = useState(false)
  const [session, setSession] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      const response = await fetch(signup ? '/api/auth/signup' : '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
        signal: AbortSignal.timeout(15000)
      })
      const data = await response.json()
      if (!response.ok) return setError(data.error || 'Please try again.')
      // Keep the token in memory for this preview.
      setSession(data)
    } catch {
      setError('Could not reach the API. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (session) return <section>
    <div role="status">Signed in as {session.user.name} · {session.user.role}</div>
    <button onClick={() => { setSession(null); setSignup(false) }}>Sign out</button>
  </section>

  return <form onSubmit={submit}>
    <h2>{signup ? 'Create a fan account' : 'Sign in'}</h2>
    {signup && <label>Name<input name="name" autoComplete="name" maxLength={80} required /></label>}
    <label>Email<input name="email" type="email" autoComplete="email" required /></label>
    <label>Password<input name="password" type="password" minLength={8}
      placeholder="At least 8 characters" autoComplete={signup ? 'new-password' : 'current-password'} required /></label>
    {error && <div role="alert">{error}</div>}
    <div className="actions">
      <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="switch" disabled={busy}
        onClick={() => { setSignup(!signup); setError('') }}>
        {signup ? 'Back to sign in' : 'Create account'}
      </button>
    </div>
  </form>
}
