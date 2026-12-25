export async function checkHealth(request = fetch, delay = 700, path = '/api/health') {
  // Express can restart while Vite reloads the page. Only retry this read.
  const signal = AbortSignal.timeout(5000)
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await request(path, { signal })
      if (response.ok) return (await response.json()).status === 'ok'
      if (![502, 503, 504].includes(response.status)) return false
    } catch (error) {
      if (signal.aborted || !(error instanceof TypeError)) return false
    }
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, delay))
  }
  return false
}
