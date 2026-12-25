import React from 'react'
import { AccountForm } from '../components/AccountForm.jsx'
import { ConnectionStatus } from '../components/ConnectionStatus.jsx'

export function FanAccountsPage() {
  return <main>
    <small>03 / 16 &nbsp; • &nbsp; FAN ACCOUNTS</small>
    <h1>Krikbuzz <em>Live</em></h1>
    <AccountForm />
    <ConnectionStatus />
  </main>
}
