export async function submitCredentials(action, fields) {
  const response = await fetch('/api/auth/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
    signal: AbortSignal.timeout(15000)
  })
  return { ok: response.ok, data: await response.json() }
}

export async function restoreSession(signal) {
  const response = await fetch('/api/auth/session', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)])
  })
  if (response.status === 204) return null
  if (!response.ok) throw Error('Could not check your sign-in.')
  return response.json()
}

export async function endSession() {
  const response = await fetch('/api/auth/session', { method: 'DELETE', signal: AbortSignal.timeout(7000) })
  if (response.status !== 204) throw Error('Could not sign out.')
}
