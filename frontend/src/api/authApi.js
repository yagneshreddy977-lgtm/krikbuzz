export async function submitCredentials(action, fields) {
  const response = await fetch('/api/auth/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
    signal: AbortSignal.timeout(15000)
  })
  return { ok: response.ok, data: await response.json() }
}
