import React, { useEffect, useState } from 'react'
import { AccountForm } from '../components/AccountForm.jsx'
import { ConnectionStatus } from '../components/ConnectionStatus.jsx'
import { DemoScoreboard } from '../components/DemoScoreboard.jsx'

const matchViews = ['match', 'scorecard', 'predictions', 'chat', 'archive']

function currentView() {
  const route = window.location.hash.slice(1)
  return route === 'account' || matchViews.includes(route) ? route : 'match'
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
    <a className="skip-link" href="#main-content" onClick={event => {
      event.preventDefault()
      document.getElementById('main-content').focus()
    }}>Skip to content</a>
    <header className="site-header">
      <a className="brand" href="#match" aria-label="Krikbuzz Live match centre">
        <span className="brand-mark" aria-hidden="true">K</span>
        <span>Krikbuzz <em>Live</em></span>
      </a>
      <nav aria-label="Main navigation">
        <a href="#match" aria-current={view !== 'account' && view !== 'archive' ? 'page' : undefined}>Match centre</a>
        <a href="#archive" aria-current={view === 'archive' ? 'page' : undefined}>Results</a>
      </nav>
      <a className="account-nav" href="#account" aria-current={view === 'account' ? 'page' : undefined}>
        {session ? 'Account' : 'Sign in'} <span aria-hidden="true">↗</span>
      </a>
    </header>
    <main id="main-content" tabIndex={-1}>
      {/* Keep the socket and signed-in session active as fans switch views. */}
      <div hidden={view === 'account'}><DemoScoreboard session={session} view={view} /></div>
      <div hidden={view !== 'account'} className="account-layout">
        <div className="account-intro">
          <p className="eyebrow">Fan account</p>
          <h1>Get closer<br />to the game.</h1>
          <p>Sign in to predict the next over, climb the leaderboard, and join match chat.</p>
          <a href="#match" className="text-link">← Back to the live match</a>
        </div>
        <div className="account-card"><AccountForm session={session} onSessionChange={setSession} /></div>
      </div>
      <footer className="site-footer">
        <span>Krikbuzz Live · Cricket simulator</span>
        <details className="connection-details">
          <summary>Connection status</summary>
          <ConnectionStatus />
        </details>
      </footer>
    </main>
  </>
}
