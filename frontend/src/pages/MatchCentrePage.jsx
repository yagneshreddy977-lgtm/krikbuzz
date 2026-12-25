import React, { useEffect, useState } from 'react'
import { AccountForm } from '../components/AccountForm.jsx'
import { ConnectionStatus } from '../components/ConnectionStatus.jsx'
import { DemoScoreboard } from '../components/DemoScoreboard.jsx'
import { FanProfile } from '../components/FanProfile.jsx'
import { initials, MatchDirectory, RosterDirectory } from '../components/CricketDirectory.jsx'
import '../styles/directory.css'

const sections = ['matches', 'fixtures', 'teams', 'players']
const panes = ['scorecard', 'predictions', 'chat', 'archive']
const validId = value => /^[a-z0-9-]{1,80}$/.test(value ?? '')

function readRoute() {
  const [page, item, pane] = window.location.hash.slice(1).split('/')
  if (sections.includes(page)) return { page, item: validId(item) ? item : undefined }
  if (page === 'match') return { page, matchId: validId(item) ? item : 'demo', pane: panes.includes(pane) ? pane : 'match' }
  if (panes.includes(page)) return { page: 'match', matchId: 'demo', pane: page }
  if (page === 'account') {
    if (['predictions', 'chat'].includes(item)) return { page, destination: '#match/demo/' + item }
    const destination = validId(item) && ['predictions', 'chat'].includes(pane) ? '#match/' + item + '/' + pane : null
    return { page, destination }
  }
  return { page: 'matches' }
}

export function MatchCentrePage() {
  const [route, setRoute] = useState(readRoute)
  const [session, setSession] = useState(null)
  useEffect(() => {
    function navigate() {
      setRoute(readRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  function changeSession(next) {
    setSession(next)
    if (next && route.destination) window.location.replace(route.destination)
  }

  const { page, item } = route
  return <>
    <a className="skip-link" href="#main-content" onClick={event => {
      event.preventDefault()
      document.getElementById('main-content').focus()
    }}>Skip to content</a>
    <header className="site-header">
      <a className="brand" href="#matches" aria-label="Cricbuzz home">
        <span className="brand-mark" aria-hidden="true">C</span>
        <span>Cricbuzz</span>
      </a>
      <nav aria-label="Main navigation">
        {sections.map(section => <a key={section} href={'#' + section}
          aria-current={page === section || (page === 'match' && section === 'matches') ? 'page' : undefined}>
          {section[0].toUpperCase() + section.slice(1)}
        </a>)}
      </nav>
      <a className="account-nav" href="#account" aria-current={page === 'account' ? 'page' : undefined}>
        {session && <span className="avatar avatar-small" aria-hidden="true">{initials(session.user.name)}</span>}
        {session ? 'Profile' : 'Sign in'}
      </a>
    </header>
    <main id="main-content" tabIndex={-1}>
      {(page === 'matches' || page === 'fixtures') && <MatchDirectory fixturesOnly={page === 'fixtures'} />}
      {(page === 'teams' || page === 'players') && <RosterDirectory key={page} view={page} selected={item} />}
      {page === 'match' && <DemoScoreboard key={route.matchId} matchId={route.matchId} session={session} view={route.pane} />}
      {page === 'account' && (session ?
        <FanProfile key={session.user.id} session={session} onSignOut={() => setSession(null)} /> :
        <section className="auth-sheet" aria-label="Fan account">
          <div className="auth-intro"><a className="back-to-matches" href={route.destination ?? '#matches'}>← Go back</a>
            <h1>Fan account</h1><p>Sign in to predict overs and join the conversation.</p></div>
          <div className="account-card"><AccountForm session={session} onSessionChange={changeSession} /></div>
        </section>)}
      <footer className="site-footer">
        <span>Cricbuzz · Cricket simulation</span>
        <details className="connection-details">
          <summary>Connection status</summary>
          <ConnectionStatus />
        </details>
      </footer>
    </main>
  </>
}
