import React from 'react'
import { AccountForm } from '../components/AccountForm.jsx'
import { ConnectionStatus } from '../components/ConnectionStatus.jsx'
import { DemoScoreboard } from '../components/DemoScoreboard.jsx'

export function FanAccountsPage() {
  return <main>
    <h1>Krikbuzz <em>Live</em></h1>
    <DemoScoreboard />
    <AccountForm />
    <ConnectionStatus />
  </main>
}
