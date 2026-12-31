import React, { useEffect, useState } from 'react'
import { fetchMatches, fetchRecentBalls, fetchCommentaryUpdates } from '../api/matchApi.js'
import { fanRequest } from '../api/fanApi.js'
import { connectMatchSocket, createMatchChatFeed } from '../api/matchSocket.js'
import { usePageVisibility } from '../hooks/usePageVisibility.js'
import { MatchScorecard } from './MatchScorecard.jsx'
import { OverPredictions } from './OverPredictions.jsx'
import { MatchChat } from './MatchChat.jsx'
import { MatchHistory } from './MatchHistory.jsx'
import { DeliveryOverview, RecentBallMarks } from './DeliveryOverview.jsx'
import { MatchCommentary } from './MatchCommentary.jsx'
import { TeamFaceoff, TeamMark } from './CricketDirectory.jsx'
import { AskMatch } from './AskMatch.jsx'
import { NotFoundPage } from './NotFoundPage.jsx'
import { deliveryMoment, pointsMoment, ScoreMoment, winnerMoment, WinnerPick } from './MatchMoments.jsx'
import '../styles/scoreboard.css'

export function DemoScoreboard({ session, view, matchId, winnerPick, onWinnerPick }) {
  const [match, setMatch] = useState(null)
  const [balls, setBalls] = useState([])
  const [status, setStatus] = useState('loading')
  const [chatFeed] = useState(createMatchChatFeed)
  const [deliveryEvent, setDeliveryEvent] = useState(null)
  const [settledOver, setSettledOver] = useState(null)
  const [award, setAward] = useState(null)
  const userId = session?.user.id
  const token = session?.token
  const visible = usePageVisibility()
  useEffect(() => {
    if (!token || !settledOver) return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6000)])
    fanRequest(matchId, 'predictions/mine', { token, signal }).then(({ predictions }) => {
      if (controller.signal.aborted) return
      const result = predictions.find(item => item.cycle === settledOver.cycle &&
        item.innings === settledOver.innings && item.over === settledOver.over)
      if (result?.points > 0) {
        setAward({ userId, cycle: settledOver.cycle, seq: settledOver.seq, points: result.points })
      }
    }).catch(() => { /* Prediction results are still available in the Predictions tab. */ })
    return () => controller.abort()
  }, [matchId, settledOver, token, userId])

  useEffect(() => {
    const controller = new AbortController()
    let timer
    let disconnect
    let live = false
    let loading = false
    async function loadMatch() {
      if (loading || document.hidden || controller.signal.aborted) return
      loading = true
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
        setBalls(recent.filter(ball => ball.cycle === next.cycle))
        disconnect = connectMatchSocket({
          matchId: next.id, since: next.lastSeq, onChat: chatFeed.update,
          onHistoryExpired() {
            live = false
            disconnect()
            disconnect = null
            setDeliveryEvent(null)
            setSettledOver(null)
            void loadMatch()
          },
          onStatus(nextStatus) {
            live = nextStatus === 'connected'
            setStatus(nextStatus)
          },
          onBall(ball) {
            setMatch(current => ({
              ...current,
              lastSeq: ball.seq,
              cycle: ball.cycle,
              battingTeamId: current.teams[ball.innings - 1].id,
              innings: ball.innings,
              score: ball.scoreAfter,
              result: ball.result,
              nextDelivery: ball.nextDelivery
            }))
            setBalls(current => current[0]?.cycle === ball.cycle ? [ball, ...current] : [ball])
            if (live && (ball.isWicket || ball.boundary === 4 || ball.boundary === 6 || ball.result)) {
              setDeliveryEvent(ball)
            }
            if (live && (ball.inningsEnded || (ball.isLegal && ball.scoreAfter.legalBalls % 6 === 0))) {
              setSettledOver(ball)
            }
          }
        })
      } catch {
        if (!controller.signal.aborted) {
          setStatus('unavailable')
          timer = setTimeout(loadMatch, 1000)
        }
      } finally {
        loading = false
      }
    }
    function resumeLoad() {
      if (!document.hidden && !disconnect) {
        clearTimeout(timer)
        void loadMatch()
      }
    }
    document.addEventListener('visibilitychange', resumeLoad)
    void loadMatch()
    return () => {
      document.removeEventListener('visibilitychange', resumeLoad)
      clearTimeout(timer)
      controller.abort()
      disconnect?.()
    }
  }, [matchId, chatFeed])

  const recent = balls.slice(0, 6)
  const pendingCommentary = view === 'match' && recent.some(ball => ball.commentarySource === 'pending')
  useEffect(() => {
    if (!pendingCommentary || !visible) return
    const controller = new AbortController()
    let timer
    async function refresh() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)])
        const updates = await fetchCommentaryUpdates(matchId, signal)
        if (!controller.signal.aborted) {
          setBalls(current => current.map(ball => {
            const update = updates.find(item => item.seq === ball.seq)
            return update?.commentary ? { ...ball, ...update } : ball
          }))
        }
      } catch { /* Keep the currently displayed commentary. */ }
      finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 1700)
      }
    }
    timer = setTimeout(refresh, 1000)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [matchId, pendingCommentary, visible])

  const teamName = id => match?.teams.find(team => team.id === id)?.name
  const score = match?.score
  const pickedTeam = winnerPick?.cycle === match?.cycle
    ? match?.teams.find(team => team.id === winnerPick?.teamId) : null
  const activeEvent = deliveryEvent?.cycle === match?.cycle ? deliveryEvent : null
  const deliveryFlash = activeEvent ? deliveryMoment(activeEvent, match.teams, pickedTeam?.id) : null
  const winnerResult = winnerMoment(match?.result, pickedTeam)
  const awardedPoints = award && award.userId === userId && award.cycle === match?.cycle ? award.points : null

  function savePick(teamId) {
    onWinnerPick(matchId, teamId ? { cycle: match.cycle, teamId } : null)
  }
  const nextDelivery = match?.nextDelivery
  const breakLabel = breakLabels[nextDelivery?.phase]
  const state = status === 'unavailable' ? 'Reconnecting' :
    status === 'loading' ? 'Connecting' : match?.result ? 'Final' :
    match?.nextDelivery?.phase === 'innings' ? 'Innings break' : score ? 'Live' : 'Upcoming'
  const matchUrl = '#match/' + matchId
  const used = score && match.overs ? Math.min(100, 100 * score.legalBalls / (match.overs * 6)) : 0
  const announceScore = score && (view === 'match' || view === 'scorecard')
  const fullOvers = score && Math.floor(score.legalBalls / 6)
  const ballsInOver = score && score.legalBalls % 6

  if (status === 'missing') return <NotFoundPage title="Match not found" message="This match link may be out of date." />

  return <>
    <a className="back-to-matches" href="#matches">← All matches</a>
    <section className="match-hero" aria-labelledby="match-title">
      <div className="hero-content">
        <div className="match-meta">
          <span className="match-status" data-state={state} role="status">{state}</span>
          {match && <>
            <span className="match-format">Demo match · {match.overs} overs per side</span>
            <span className="match-format-compact">Demo · {match.overs} overs</span>
          </>}
        </div>
        <p className="visually-hidden" role="status" aria-atomic="true">{announceScore &&
          `${teamName(match.battingTeamId)}: ${score.runs} runs, ${score.wickets} wickets after ${fullOvers} ${fullOvers === 1 ? 'over' : 'overs'}` +
          (ballsInOver ? ` and ${ballsInOver} ${ballsInOver === 1 ? 'ball' : 'balls'}.` : '.')}</p>
        {status === 'connected' && match?.simulated && breakLabel &&
          <DeliveryCountdown key={nextDelivery.at} at={nextDelivery.at} label={breakLabel} />}
        <div className="hero-matchup">
          {match && <div className="hero-flags"><TeamFaceoff teams={match.teams} /></div>}
          <h1 id="match-title">{match ? match.teams.map((team, index) => <React.Fragment key={team.id}>
            {index > 0 && <span className="hero-versus">{' vs '}</span>}
            <span className="hero-team">
              <span className="hero-team-flag"><TeamMark team={team} /></span>
              {team.name}
            </span>
          </React.Fragment>) : 'Live cricket'}</h1>
        </div>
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
            <div className="score-moments">
              <ScoreMoment key={'ball-' + activeEvent?.seq} moment={deliveryFlash} />
              {awardedPoints && <ScoreMoment key={'points-' + award.seq} moment={pointsMoment(awardedPoints)} />}
            </div>
          </div>
          <div className="innings-meter" role="progressbar" aria-label="Legal balls in the innings"
            aria-valuenow={score.legalBalls} aria-valuemin={0} aria-valuemax={match.overs * 6}>
            <span style={{ width: used + '%' }} />
          </div>
          {match.result ? <p className="match-context">{match.result.by === 'tie' ? 'Match tied' :
            teamName(match.result.winnerId) + ' won by ' + match.result.margin + ' ' +
              (match.result.margin === 1 ? match.result.by.slice(0, -1) : match.result.by)}</p>
            : score.target !== null && <p className="match-context">Target <strong>{score.target}</strong> · Need <strong>{score.runsRequired}</strong> from {score.ballsRemaining} balls</p>}
        </> : <p className="match-context" role="status">{status === 'connected' && match?.scheduledAt ? 'Scheduled for ' + new Date(match.scheduledAt).toLocaleString() :
          status === 'connected' ? 'Waiting for the first delivery…' :
          status === 'unavailable' ? 'The live feed is unavailable. Retrying…' : 'Loading the live match…'}</p>}
        {score && status === 'unavailable' && <p className="match-context">Showing the last saved score.</p>}
        <div className="winner-pick-result" role="status" aria-atomic="true">
          <ScoreMoment key={match?.cycle} moment={winnerResult} />
        </div>
        {recent.length > 0 && <div className="hero-recent">
          <span>Recent balls</span>
          <RecentBallMarks balls={recent} />
        </div>}
        {score && match.cycle != null && <WinnerPick match={match} pickedTeamId={pickedTeam?.id} onPick={savePick} />}
      </div>
      <p className="match-photo-credit">
        <a href="https://commons.wikimedia.org/wiki/File:Lord%27s_Cricket_Ground_in_2026.jpg">Lord’s photo by Daniel Cooper</a>
        {' · '}<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
        {' · Cropped to fit'}
      </p>
    </section>
    {match && <MatchTabs matchUrl={matchUrl} view={view} />}
    {match && view === 'match' && <DeliveryOverview balls={recent} session={session} match={match} />}
    {match && view === 'scorecard' && <section className="match-content"><h2>Full scorecard</h2><MatchScorecard match={match} /></section>}
    {match && view === 'predictions' && <section className="match-content"><h2>Over predictions</h2><OverPredictions match={match} session={session} /></section>}
    {match && view === 'chat' && <section className="match-content"><h2>Fan chat</h2>
      <MatchChat matchId={match.id} session={session} chatFeed={chatFeed} connection={status} /></section>}
    {match && view === 'ask' && <section className="match-content"><h2>Ask the Match</h2><AskMatch key={match.id} matchId={match.id} /></section>}
    {match && view === 'commentary' && <MatchCommentary match={match} liveDeliveries={balls} />}
    {match && view === 'archive' && <section className="match-content"><h2>Completed demo matches</h2><MatchHistory match={match} /></section>}
  </>
}

const matchTabs = {
  match: 'Overview', scorecard: 'Scorecard', predictions: 'Predictions', chat: 'Fan chat',
  ask: 'Ask the Match', commentary: 'Commentary', archive: 'Archive'
}
const mainMobileTabs = ['match', 'scorecard', 'commentary', 'predictions']
const moreMobileTabs = ['chat', 'ask', 'archive']

function MatchTabs({ matchUrl, view }) {
  function link(key, label = matchTabs[key]) {
    return <a href={key === 'match' ? matchUrl : matchUrl + '/' + key} key={key}
      aria-current={view === key ? 'page' : undefined}>{label}</a>
  }

  return <>
    <nav className="match-tabs match-tabs-desktop" aria-label="Match sections">
      {Object.keys(matchTabs).map(key => link(key))}
    </nav>
    <nav className="match-tabs match-tabs-mobile" aria-label="Match sections">
      {mainMobileTabs.map(key => link(key, key === 'predictions' ? 'Predict' : matchTabs[key]))}
      <details className="match-more" key={view}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
        }}
        onKeyDown={event => {
          if (event.key !== 'Escape' || !event.currentTarget.open) return
          event.preventDefault()
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary').focus()
        }}>
        <summary aria-label={moreMobileTabs.includes(view) ? 'More match sections, ' + matchTabs[view] + ' selected' : 'More match sections'}
          data-current={moreMobileTabs.includes(view) || undefined}>More</summary>
        <div className="match-more-links">
          {moreMobileTabs.map(key => link(key))}
        </div>
      </details>
    </nav>
  </>
}

const breakLabels = {
  over: 'Next over in',
  innings: 'Second innings in'
}

function DeliveryCountdown({ at, label }) {
  const deadline = Date.parse(at)
  const secondsLeft = () => Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  const [seconds, setSeconds] = useState(secondsLeft)
  useEffect(() => {
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) clearInterval(timer)
    }, 250)
    return () => clearInterval(timer)
  }, [deadline])
  if (!seconds) return null
  const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  return <p className="match-context delivery-countdown">
    {label} <strong>{clock}</strong>
  </p>
}
