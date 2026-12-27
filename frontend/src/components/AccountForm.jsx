import React, { useLayoutEffect, useRef, useState } from 'react'
import { submitCredentials } from '../api/authApi.js'
import { FloatingInput } from './FloatingInput.jsx'
import '../styles/account.css'

const emailKey = 'krikbuzz.remembered-email'

function savedEmail() {
  try { return localStorage.getItem(emailKey) ?? '' } catch { return '' }
}

export function AccountForm({ onSessionChange }) {
  const [signup, setSignup] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState(savedEmail)
  const [remember, setRemember] = useState(() => Boolean(email))
  const heading = useRef(null)
  const modeChanged = useRef(false)

  useLayoutEffect(() => {
    if (!modeChanged.current) return
    modeChanged.current = false
    heading.current.focus()
  }, [signup])

  async function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      const { ok, data } = await submitCredentials(signup ? 'signup' : 'login', fields)
      if (!ok) return setError(data.error || 'Please try again.')
      if (!signup) {
        try {
          if (remember) localStorage.setItem(emailKey, fields.email.trim())
          else localStorage.removeItem(emailKey)
        } catch { /* Sign-in works when browser storage is blocked. */ }
      }
      onSessionChange(data)
    } catch {
      setError('Could not reach the API. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return <form className="account-form" onSubmit={submit}>
    <header className="account-form-heading">
      <h1 ref={heading} tabIndex={-1}>{signup ? 'Create a fan account' : 'Sign in'}</h1>
      <p>{signup ? 'Join the match chat and make over predictions.' : 'Sign in to join the conversation and make predictions.'}</p>
    </header>
    {signup && <FloatingInput label="Name" name="name" autoComplete="name" maxLength={80} />}
    <FloatingInput label="Email" name="email" type="email" icon="email" autoComplete="username"
      value={email} onChange={event => setEmail(event.target.value)} />
    <FloatingInput key={signup ? 'signup-password' : 'login-password'} label="Password" name="password"
      type="password" icon="lock" minLength={signup ? 8 : undefined} autoComplete={signup ? 'new-password' : 'current-password'}
      aria-describedby={signup ? 'signup-password-help' : undefined} />
    {signup && <p id="signup-password-help" className="account-help">Use at least 8 characters.</p>}
    {!signup && <label className="account-remember"><input type="checkbox" checked={remember} onChange={event => {
      setRemember(event.target.checked)
      if (!event.target.checked) {
        try { localStorage.removeItem(emailKey) } catch { /* Storage may be blocked. */ }
      }
    }} /> Remember my email</label>}
    {error && <p className="account-error" role="alert">{error}</p>}
    <button className="account-submit" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
    <div className="account-alternative">
      <span>{signup ? 'Already have an account?' : 'New to Krikbuzz?'}</span>
      <button type="button" className="account-switch" disabled={busy}
        onClick={() => { modeChanged.current = true; setSignup(!signup); setError('') }}>
        {signup ? 'Back to sign in' : 'Create account'}
      </button>
    </div>
  </form>
}
