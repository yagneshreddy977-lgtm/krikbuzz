import React, { useEffect, useState } from 'react'
import { checkHealth } from '../api/healthApi.js'

export function ConnectionStatus() {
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

  return <section>
    <div role="status">{status}<br />{database}</div>
    <button disabled={status.startsWith('Checking')} onClick={check}>Check again</button>
  </section>
}
