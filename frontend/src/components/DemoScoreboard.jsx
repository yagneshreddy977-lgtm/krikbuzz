import React, { useEffect, useState } from 'react'
import { fetchDemoMatch, fetchRecentBalls } from '../api/matchApi.js'
import '../styles/scoreboard.css'

function describeBall(ball) {
  if (ball.isWicket) return 'Wicket'
  if (ball.extraType === 'wide') return 'Wide'
  if (ball.extraType === 'no_ball') return 'No-ball'
  if (ball.boundary === 4) return 'Four'
  if (ball.boundary === 6) return 'Six'
  const runs = ball.runs + ball.extras
  if (runs === 0) return 'Dot ball'
  return runs === 1 ? '1 run' : runs + ' runs'
}

export function DemoScoreboard() {
  const [match, setMatch] = useState(null)
  const [balls, setBalls] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    const controller = new AbortController()
    let timer
    let lastSeq = -1
    async function refresh() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4500)])
        const next = await fetchDemoMatch(signal)
        if (next && lastSeq !== next.lastSeq) {
          const recent = await fetchRecentBalls(next.lastSeq, signal)
          if (controller.signal.aborted) return
          setBalls(recent)
          lastSeq = next.lastSeq
        }
        if (controller.signal.aborted) return
        setMatch(next)
        setStatus('connected')
      } catch {
        if (!controller.signal.aborted) setStatus('unavailable')
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 1000)
      }
    }
    void refresh()
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [])

  const teamName = id => match?.teams.find(team => team.id === id)?.name
  const score = match?.score
  return <section className="demo-scoreboard" aria-labelledby="demo-title">
    <header className="demo-heading">
      <h2 id="demo-title">{match?.teams.map(team => team.name).join(' vs ') ?? 'Demo match'}</h2>
      {score && <span className="demo-status">{match.result ? 'Final' : status === 'connected' ? 'Live demo' : 'Reconnecting'}</span>}
    </header>
    {status === 'loading' && <p role="status">Loading the demo match…</p>}
    {status === 'unavailable' && <p role="status">
      {score ? 'Showing the last saved score. Reconnecting…' : 'Could not load the demo. Retrying…'}
    </p>}
    {status === 'connected' && !score && <p role="status">Waiting for the first delivery…</p>}
    {score && <>
      <div className="demo-score-line">
        <div><p>{teamName(match.battingTeamId)} batting · Innings {match.innings}</p>
          <strong>{score.runs}/{score.wickets}</strong>
        </div>
        <div><p>{score.overs} / {match.overs} overs</p>
          <p>Run rate {score.runRate?.toFixed(2) ?? '—'}</p>
        </div>
      </div>
      {match.result ? <p>{match.result.by === 'tie' ? 'Match tied' :
        `${teamName(match.result.winnerId)} won by ${match.result.margin} ${match.result.by}`}</p>
        : score.target !== null && <p>Target {score.target} · Need {score.runsRequired} from {score.ballsRemaining} balls</p>}
      {balls.length > 0 && <div className="demo-deliveries">
        <h3>Recent deliveries</h3>
        <ul>
          {balls.map(ball => <li key={ball.seq}>
            <span>#{ball.seq}</span>
            <span>{ball.bowler} to {ball.batter}</span>
            <strong>{describeBall(ball)}</strong>
          </li>)}
        </ul>
      </div>}
    </>}
  </section>
}
