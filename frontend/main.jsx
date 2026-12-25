import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { checkHealth } from './health.js'

function App() {
  const [status, setStatus] = useState('Checking connection…')
  async function check() {
    setStatus('Checking connection…')
    setStatus(await checkHealth() ? 'API connected' : 'API unavailable')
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
