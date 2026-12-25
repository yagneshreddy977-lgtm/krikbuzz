import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

function App() {
  const [status, setStatus] = useState('Checking connection…')
  async function check() {
    setStatus('Checking connection…')
    try {
      // Stop waiting after five seconds so the fan can retry.
      const response = await fetch('/api/health', { signal: AbortSignal.timeout(5000) })
      if (!response.ok || (await response.json()).status !== 'ok') throw Error()
      setStatus('API connected')
    } catch {
      setStatus('API unavailable')
    }
  }
  useEffect(() => { check() }, [])

  return <main>
    <small>01 / 16 &nbsp; • &nbsp; PROJECT SETUP</small>
    <h1>Krikbuzz <em>Live</em></h1>
    <section>
      <span role="status">{status}</span>
      <button disabled={status.startsWith('Checking')} onClick={check}>Check again</button>
    </section>
  </main>
}

createRoot(document.getElementById('root')).render(<App />)
