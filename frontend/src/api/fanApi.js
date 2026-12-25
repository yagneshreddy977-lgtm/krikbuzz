export async function fanRequest(matchId, path, { token, body, signal } = {}) {
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/' + path, {
    method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(6000)
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Try again in a moment.')
  return data
}
