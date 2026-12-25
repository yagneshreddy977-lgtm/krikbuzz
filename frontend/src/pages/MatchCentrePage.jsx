import React, { useEffect, useState } from 'react'
import { AccountForm } from '../components/AccountForm.jsx'
import { ConnectionStatus } from '../components/ConnectionStatus.jsx'
import { DemoScoreboard } from '../components/DemoScoreboard.jsx'

function currentView() {
  return window.location.hash === '#account' ? 'account' : 'match'
}

export function MatchCentrePage() {
  const [view, setView] = useState(currentView)
  const [session, setSession] = useState(null)
  useEffect(() => {
    function navigate() { setView(currentView()) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  return <>
    <header className="site-header">
      <a className="brand" href="#match" aria-label="Krikbuzz Live match centre">
        <img src="/favicon.png" width="32" height="32" alt="" />
        Krikbuzz <em>Live</em>
      </a>
      <nav aria-label="Main navigation">
        <a href="#match" aria-current={view === 'match' ? 'page' : undefined}>Match</a>
        <a href="#account" aria-current={view === 'account' ? 'page' : undefined}>Account</a>
      </nav>
    </header>
    <main>
      <h1>{view === 'match' ? 'Match centre' : 'Fan account'}</h1>
      {/* Keep the socket and signed-in session active as fans switch views. */}
      <div hidden={view !== 'match'}><DemoScoreboard session={session} /></div>
      <div hidden={view !== 'account'} className="account-card"><AccountForm session={session} onSessionChange={setSession} /></div>
      <details className="connection-details">
        <summary>Connection status</summary>
        <ConnectionStatus />
      </details>
    </main>
  </>
}
