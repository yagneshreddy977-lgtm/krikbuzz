import React, { useEffect, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'

export function MatchHistory({ match }) {
  const [open, setOpen] = useState(false)
  return <details className="fan-panel" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Completed demo matches</summary>
    {open && <HistoryPanel match={match} />}
  </details>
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
    {!history && !error && <p>Loading match history…</p>}
    {history?.length === 0 && <p>No completed matches yet.</p>}
    {history?.length > 0 && <ol className="match-history">
      {history.map(game => <li key={game.cycle}>
        <h3>Match {game.cycle} · {describeResult(game, teamName)}</h3>
        <p>{(game.innings ?? []).map(item =>
          `${teamName(item.teamId)} ${item.runs}/${item.wickets} (${Math.floor(item.legalBalls / 6)}.${item.legalBalls % 6} ov)`
        ).join(' · ')}</p>
        <time dateTime={game.endedAt}>{new Date(game.endedAt).toLocaleString()}</time>
      </li>)}
    </ol>}
  </div>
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
