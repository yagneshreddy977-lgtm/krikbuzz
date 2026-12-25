import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { checkHealth } from './health.js'
import { Account } from './Account.jsx'

function App() {
  const [status, setStatus] = useState('Checking connection…')
  const [database, setDatabase] = useState('')
  async function check() {
    setStatus('Checking connection…')
    setDatabase('')
    const api = await checkHealth()
    if (api) {
      const ready = await checkHealth(fetch, 700, '/api/ready')
      setDatabase(ready ? 'PostgreSQL connected' : 'PostgreSQL unavailable')
    }
    setStatus(api ? 'API connected' : 'API unavailable')
  }
  useEffect(() => { check() }, [])

  return <main>
    <small>03 / 16 &nbsp; • &nbsp; FAN ACCOUNTS</small>
    <h1>Krikbuzz <em>Live</em></h1>
    <Account />
    <section>
      <div role="status">{status}<br />{database}</div>
      <button disabled={status.startsWith('Checking')} onClick={check}>Check again</button>
    </section>
  </main>
}

createRoot(document.getElementById('root')).render(<App />)
