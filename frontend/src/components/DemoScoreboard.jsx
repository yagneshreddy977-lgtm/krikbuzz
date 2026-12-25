import React, { useEffect, useState } from 'react'
import { fetchMatches, fetchRecentBalls } from '../api/matchApi.js'
import { connectMatchSocket } from '../api/matchSocket.js'
import { MatchScorecard } from './MatchScorecard.jsx'
import { OverPredictions } from './OverPredictions.jsx'
import { MatchChat } from './MatchChat.jsx'
import { MatchHistory } from './MatchHistory.jsx'
import { DeliveryOverview } from './DeliveryOverview.jsx'
import { matchPhoto } from './CricketDirectory.jsx'
import '../styles/scoreboard.css'

export function DemoScoreboard({ session, view, matchId }) {
  const [match, setMatch] = useState(null)
  const [balls, setBalls] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    const controller = new AbortController()
    let timer
    let disconnect
    async function loadMatch() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4500)])
        const next = (await fetchMatches(signal)).find(item => item.id === matchId)
        if (!next) {
          if (!controller.signal.aborted) setStatus('missing')
          return
        }
        const recent = await fetchRecentBalls(matchId, next.lastSeq, signal)
        if (controller.signal.aborted) return
        setMatch(next)
        setBalls(recent)
        disconnect = connectMatchSocket({
          matchId: next.id, since: next.lastSeq, onStatus: setStatus,
          onBall(ball) {
            setMatch(current => ({
              ...current,
              lastSeq: ball.seq,
              cycle: ball.cycle,
              battingTeamId: current.teams[ball.innings - 1].id,
              innings: ball.innings,
              score: ball.scoreAfter,
              result: ball.result
            }))
            setBalls(current => [ball, ...current].slice(0, 6))
          }
        })
      } catch {
        if (!controller.signal.aborted) {
          setStatus('unavailable')
          timer = setTimeout(loadMatch, 1000)
        }
      }
    }
    void loadMatch()
    return () => {
      clearTimeout(timer)
      controller.abort()
      disconnect?.()
    }
  }, [matchId])

  const teamName = id => match?.teams.find(team => team.id === id)?.name
  const score = match?.score
  const state = status === 'missing' ? 'Unavailable' : status === 'unavailable' ? 'Reconnecting' :
    status === 'loading' ? 'Connecting' : match?.result ? 'Final' : score ? 'Live' : 'Upcoming'
  const matchUrl = '#match/' + matchId
  const pages = [
    ['match', 'Overview'], ['scorecard', 'Scorecard'], ['predictions', 'Predictions'],
    ['chat', 'Fan chat'], ['archive', 'Archive']
  ]
  const used = score && match.overs ? Math.min(100, 100 * score.legalBalls / (match.overs * 6)) : 0

  return <>
    <a className="back-to-matches" href="#matches">← All matches</a>
    <section className="match-hero" aria-labelledby="match-title" style={{ '--match-photo': 'url(' + matchPhoto(matchId) + ')' }}>
      <div className="hero-content">
        <div className="match-meta">
          <span className="match-status" data-state={state} role="status">{state}</span>
          <span>Demo match{match?.overs && ' · ' + match.overs + ' overs per side'}</span>
        </div>
        <h1 id="match-title">{match?.teams.map(team => team.name).join(' vs ') ?? 'Live cricket'}</h1>
        {score ? <>
          <div className="hero-score">
            <div className="score-main">
              <span className="batting-side">{teamName(match.battingTeamId)} batting</span>
              <strong>{score.runs}<span>/{score.wickets}</span></strong>
            </div>
            <dl className="hero-stats">
              <div><dt>Overs</dt><dd>{score.overs} <small>/ {match.overs}</small></dd></div>
              <div><dt>Run rate</dt><dd>{score.runRate?.toFixed(2) ?? '—'}</dd></div>
              <div><dt>Innings</dt><dd>{match.innings} <small>/ 2</small></dd></div>
            </dl>
          </div>
          <div className="innings-meter" role="progressbar" aria-label="Legal balls in the innings"
            aria-valuenow={score.legalBalls} aria-valuemin={0} aria-valuemax={match.overs * 6}>
            <span style={{ width: used + '%' }} />
          </div>
          {match.result ? <p className="match-context">{match.result.by === 'tie' ? 'Match tied' :
            teamName(match.result.winnerId) + ' won by ' + match.result.margin + ' ' +
              (match.result.margin === 1 ? match.result.by.slice(0, -1) : match.result.by)}</p>
            : score.target !== null && <p className="match-context">Target <strong>{score.target}</strong> · Need <strong>{score.runsRequired}</strong> from {score.ballsRemaining} balls</p>}
        </> : <p className="match-context" role="status">{status === 'missing' ? 'Match not found.' :
          status === 'connected' && match?.scheduledAt ? 'Scheduled for ' + new Date(match.scheduledAt).toLocaleString() :
          status === 'connected' ? 'Waiting for the first delivery…' :
          status === 'unavailable' ? 'The live feed is unavailable. Retrying…' : 'Loading the live match…'}</p>}
        {score && status === 'unavailable' && <p className="match-context">Showing the last saved score.</p>}
      </div>
    </section>
    <nav className="match-tabs" aria-label="Match sections">
      {pages.map(([key, label]) => <a href={key === 'match' ? matchUrl : matchUrl + '/' + key} key={key}
        aria-current={view === key ? 'page' : undefined}>{label}</a>)}
    </nav>
    {view === 'match' && status !== 'missing' && <DeliveryOverview balls={balls} session={session} match={match} />}
    {view !== 'match' && !match && <section className="surface quick-detail"><p>Waiting for match data.</p></section>}
    {match && view === 'scorecard' && <section className="match-content"><h2>Full scorecard</h2><MatchScorecard match={match} /></section>}
    {match && view === 'predictions' && <section className="match-content"><h2>Over predictions</h2><OverPredictions match={match} session={session} /></section>}
    {match && view === 'chat' && <section className="match-content"><h2>Fan chat</h2><MatchChat matchId={match.id} session={session} /></section>}
    {match && view === 'archive' && <section className="match-content"><h2>Completed demo matches</h2><MatchHistory match={match} /></section>}
  </>
}
