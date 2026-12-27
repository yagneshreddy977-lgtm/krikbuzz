import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BrandReveal } from '../components/BrandReveal.jsx'
import { NotFoundPage } from '../components/NotFoundPage.jsx'
import { PredictionNotifications } from '../components/PredictionNotifications.jsx'
import { WinnerCelebrations } from '../components/WinnerCelebrations.jsx'
import { restoreSession } from '../api/authApi.js'
import { readWinnerPicks, storeWinnerPick } from '../api/winnerPicks.js'
import { initials, MatchDirectory, RosterDirectory } from '../components/CricketDirectory.jsx'
import '../styles/directory.css'

const AccountForm = lazy(() => import('../components/AccountForm.jsx').then(module => ({ default: module.AccountForm })))
const DemoScoreboard = lazy(() => import('../components/DemoScoreboard.jsx').then(module => ({ default: module.DemoScoreboard })))
const FanProfile = lazy(() => import('../components/FanProfile.jsx').then(module => ({ default: module.FanProfile })))

const sections = ['matches', 'fixtures', 'teams', 'players']
const panes = ['scorecard', 'predictions', 'chat', 'ask', 'commentary', 'archive']
const pageNames = {
  matches: 'Matches', fixtures: 'Fixtures', teams: 'Teams', players: 'Players',
  match: 'Match overview', scorecard: 'Scorecard', predictions: 'Over predictions',
  chat: 'Fan chat', ask: 'Ask the Match', commentary: 'Commentary', archive: 'Match archive', 'not-found': 'Page not found'
}
const validId = value => /^[a-z0-9-]{1,80}$/.test(value ?? '')
const accountDestinations = ['predictions', 'chat']
const appPath = () => ['/', '/index.html'].includes(window.location.pathname)

function readRoute() {
  if (!appPath()) return { page: 'not-found' }
  const [page, item, pane, extra] = window.location.hash.slice(1).replace(/\/+$/, '').split('/')
  if (extra !== undefined) return { page: 'not-found' }
  if ((!page || page === 'main-content') && item === undefined) return { page: 'matches' }
  if (sections.includes(page) && pane === undefined) {
    if (item === undefined || (['teams', 'players'].includes(page) && validId(item))) return { page, item }
  }
  if (page === 'match' && (item === undefined || validId(item)) && (pane === undefined || panes.includes(pane))) {
    return { page, matchId: item ?? 'demo', pane: pane ?? 'match' }
  }
  if (panes.includes(page) && item === undefined) return { page: 'match', matchId: 'demo', pane: page }
  if (page === 'account') {
    if (item === undefined) return { page }
    if (accountDestinations.includes(item) && pane === undefined) return { page, destination: '#match/demo/' + item }
    if (validId(item) && accountDestinations.includes(pane)) return { page, destination: '#match/' + item + '/' + pane }
  }
  return { page: 'not-found' }
}

export function MatchCentrePage() {
  const [route, setRoute] = useState(readRoute)
  const [session, setSession] = useState(null)
  const [sessionStatus, setSessionStatus] = useState('loading')
  const [sessionCheck, setSessionCheck] = useState(0)
  const [winnerPicks, setWinnerPicks] = useState(() => readWinnerPicks('guest'))
  const winnerOwner = session?.user.id ?? 'guest'
  const changeWinnerPick = useCallback((matchId, pick) => {
    storeWinnerPick(winnerOwner, matchId, pick)
    setWinnerPicks(current => ({ ...current, [matchId]: pick }))
  }, [winnerOwner])
  const [reveal, setReveal] = useState(() => route.page === 'matches' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const main = useRef(null)
  const moveFocus = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    restoreSession(controller.signal).then(saved => {
      if (controller.signal.aborted) return
      if (saved) {
        setWinnerPicks(readWinnerPicks(saved.user.id))
        setSession(saved)
      }
      setSessionStatus('ready')
    }).catch(() => {
      if (!controller.signal.aborted) setSessionStatus('unavailable')
    })
    return () => controller.abort()
  }, [sessionCheck])

  useEffect(() => {
    function navigate() {
      moveFocus.current = true
      setReveal(false)
      setRoute(readRoute())
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  const finishBrandReveal = useCallback(() => setReveal(false), [])

  function changeSession(next) {
    if (!next || !route.destination) moveFocus.current = true
    const nextOwner = next?.user.id ?? 'guest'
    if (nextOwner !== winnerOwner) setWinnerPicks(readWinnerPicks(nextOwner))
    setSession(next)
    if (next && route.destination) window.location.replace(route.destination)
  }

  const { page, item } = route
  const brandTarget = page === 'match' ? '#match/' + route.matchId : '#matches'
  const linkPrefix = appPath() ? '' : '/'
  const pageName = page === 'account' ? (session ? 'Profile' : 'Account') : pageNames[route.pane ?? page]
  useLayoutEffect(() => {
    document.title = `${pageName} · Krikbuzz`
    if (!moveFocus.current) return
    moveFocus.current = false
    window.scrollTo(0, 0)
    main.current.focus({ preventScroll: true })
  }, [route, pageName])

  return <>
    <a className="skip-link" href="#main-content" onClick={event => {
      event.preventDefault()
      main.current.focus()
    }}>Skip to content</a>
    <header className="site-header">
      <a className="brand" href={linkPrefix + brandTarget}
        aria-label={page === 'match' ? 'Krikbuzz match overview' : 'Krikbuzz home'}
        onClick={event => {
          if (linkPrefix || window.location.hash !== brandTarget || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          window.scrollTo(0, 0)
          main.current.focus({ preventScroll: true })
        }}>
        <span className="brand-mark" aria-hidden="true">K</span>
        <span>Krikbuzz</span>
      </a>
      <nav aria-label="Main navigation">
        {sections.map(section => <a key={section} href={linkPrefix + '#' + section}
          aria-current={page === section || (page === 'match' && section === 'matches') ? 'page' : undefined}>
          {section[0].toUpperCase() + section.slice(1)}
        </a>)}
      </nav>
      <a className="account-nav" href={linkPrefix + '#account'} aria-current={page === 'account' ? 'page' : undefined}>
        {session && <span className="avatar avatar-small" aria-hidden="true">{initials(session.user.name)}</span>}
        {session ? 'Profile' : sessionStatus === 'ready' ? 'Sign in' : 'Account'}
      </a>
    </header>
    <main id="main-content" ref={main} tabIndex={-1} aria-label={pageName}>
      {page === 'not-found' && <NotFoundPage key={window.location.hash} />}
      {(page === 'matches' || page === 'fixtures') && <MatchDirectory fixturesOnly={page === 'fixtures'} />}
      {(page === 'teams' || page === 'players') && <RosterDirectory key={page} view={page} selected={item} />}
      <Suspense fallback={<p role="status">Loading {pageName.toLowerCase()}…</p>}>
        {page === 'match' && <DemoScoreboard key={route.matchId} matchId={route.matchId} session={session} view={route.pane}
          winnerPick={winnerPicks[route.matchId]} onWinnerPick={changeWinnerPick} />}
        {page === 'account' && sessionStatus === 'loading' && <p role="status">Checking your sign-in…</p>}
        {page === 'account' && sessionStatus === 'unavailable' && <section className="auth-sheet" aria-label="Fan account">
          <div className="account-card">
            <h1>Account</h1>
            <p role="alert">Could not check your sign-in. Check your connection and try again.</p>
            <button type="button" onClick={() => {
              setSessionStatus('loading')
              setSessionCheck(current => current + 1)
            }}>Try again</button>
          </div>
        </section>}
        {page === 'account' && sessionStatus === 'ready' && (session ?
          <FanProfile key={session.user.id} session={session} onSignOut={() => changeSession(null)} /> :
          <section className="auth-sheet" aria-label="Fan account">
            <div className="account-card">
              <a className="back-to-matches" href={route.destination ?? '#matches'}>← Go back</a>
              <AccountForm onSessionChange={changeSession} />
            </div>
          </section>)}
      </Suspense>
    </main>
    {session && <PredictionNotifications key={session.user.id} session={session} />}
    <WinnerCelebrations key={winnerOwner} picks={winnerPicks} onPickChange={changeWinnerPick} />
    {reveal && <BrandReveal onFinish={finishBrandReveal} />}
  </>
}
