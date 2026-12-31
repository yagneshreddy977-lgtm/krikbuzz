import React, { useEffect, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'
import { ScorecardFigures } from './MatchScorecard.jsx'

export function MatchHistory({ match }) {
  return <section className="fan-panel" aria-label="Completed demo matches">
    <HistoryPanel match={match} />
  </section>
}

function HistoryPanel({ match }) {
  const [history, setHistory] = useState(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const { id, cycle } = match
  const finished = Boolean(match.result)
  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5500)])
    fanRequest(id, 'history', { signal }).then(result => {
      if (controller.signal.aborted) return
      setHistory(result.history)
      setError(false)
    }).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [id, cycle, finished, retry])

  const teamName = teamId => match.teams.find(team => team.id === teamId)?.name ?? 'Team'
  return <div className="fan-panel-body">
    {error && <div role="status"><p>Could not refresh match history.</p>
      <button onClick={() => setRetry(value => value + 1)}>Try again</button></div>}
    {!history && !error && <p role="status">Loading match history…</p>}
    {history?.length === 0 && <p role="status">No completed matches yet.</p>}
    {history?.length > 0 && <ol className="match-history">
      {history.map(game => <li key={game.cycle}>
        <h3>Match {game.cycle} · {describeResult(game, teamName)}</h3>
        <p>{(game.innings ?? []).map(item =>
          `${teamName(item.teamId)} ${item.runs}/${item.wickets} (${Math.floor(item.legalBalls / 6)}.${item.legalBalls % 6} ov)`
        ).join(' · ')}</p>
        <time dateTime={game.endedAt}>{new Date(game.endedAt).toLocaleString()}</time>
        {game.scorecard?.length > 0 && <details className="delivery-archive">
          <summary>Final scorecard</summary>
          <ScorecardFigures inningsList={game.scorecard} teamName={teamName} />
        </details>}
        {game.deliveriesAvailable !== false && <DeliveryArchive matchId={id} cycle={game.cycle} />}
      </li>)}
    </ol>}
  </div>
}

function DeliveryArchive({ matchId, cycle }) {
  const [balls, setBalls] = useState([])
  const [before, setBefore] = useState(null)
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [expired, setExpired] = useState(false)

  async function load(cursor) {
    setBusy(true)
    setError('')
    try {
      const query = cursor === null ? '' : '?before=' + cursor
      const page = await fanRequest(matchId, 'history/' + cycle + '/balls' + query)
      if (page.deliveriesExpired) {
        setBalls([])
        setBefore(null)
        setExpired(true)
        return
      }
      setBalls(current => cursor === null ? page.balls : [...current, ...page.balls])
      setBefore(page.nextBefore)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <details className="delivery-archive" onToggle={event => {
    if (event.currentTarget.open && !opened) {
      setOpened(true)
      void load(null)
    }
  }}>
    <summary>Ball-by-ball</summary>
    {busy && <p role="status">Loading deliveries…</p>}
    {error && <p role="alert">{error}</p>}
    {expired && <p role="status">The delivery log has expired. The final scorecard is still available.</p>}
    <ul className="chat-messages" aria-label="Archived deliveries">
      {balls.map(ball => <li key={ball.seq}>
        <strong>Innings {ball.innings} · {ball.over - 1}.{ball.ball ?? '—'}</strong>
        <p>{ball.bowler} to {ball.batter} · {ball.commentary} · {ball.scoreAfter.runs}/{ball.scoreAfter.wickets}</p>
      </li>)}
    </ul>
    {!busy && (before !== null || error) && <button onClick={() => load(before)}>{error ? 'Try again' : 'Older deliveries'}</button>}
  </details>
}

function describeResult(game, teamName) {
  if (game.result?.by === 'tie') return 'Tied'
  if (game.result?.winnerId) return teamName(game.result.winnerId) + ' won'
  // Early saved matches only have the final innings totals.
  const [first, second] = game.innings ?? []
  if (!first || !second) return 'Completed'
  if (first.runs === second.runs) return 'Tied'
  return teamName(first.runs > second.runs ? first.teamId : second.teamId) + ' won'
}
