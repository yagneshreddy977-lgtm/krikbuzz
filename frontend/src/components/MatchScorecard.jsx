import React, { useEffect, useState } from 'react'
import { fetchScorecard } from '../api/matchApi.js'
import '../styles/scorecard.css'

export function MatchScorecard({ match }) {
  const [open, setOpen] = useState(false)
  return <details className="match-scorecard" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Full scorecard</summary>
    {open && <ScorecardBody key={match.cycle} match={match} />}
  </details>
}

function ScorecardBody({ match }) {
  const [card, setCard] = useState(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState(null)
  const { id, lastSeq } = match

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4500)])
    fetchScorecard(id, signal).then(next => {
      if (controller.signal.aborted) return
      setCard(current => !current || next.lastSeq >= current.lastSeq ? next : current)
      setError(false)
    }).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [id, lastSeq, retry])

  const teamName = teamId => match.teams.find(team => team.id === teamId)?.name ?? 'Batting team'
  const innings = card?.innings.find(item => item.number === selected) ?? card?.innings.at(-1)
  return <div className="scorecard-body">
    {error && <div role="status">
      <p>{card ? 'Showing the last loaded scorecard.' : 'The scorecard could not load.'}</p>
      <button onClick={() => setRetry(value => value + 1)}>Try again</button>
    </div>}
    {!card && !error && <p role="status">Loading scorecard…</p>}
    {card && !innings && <p role="status">Waiting for the first innings.</p>}
    {innings && <>
      <label className="innings-control">
        Innings
        <select value={selected ?? ''} onChange={event => setSelected(Number(event.target.value) || null)}>
          <option value="">Latest innings</option>
          {card.innings.map(item => <option key={item.number} value={item.number}>
            {teamName(item.teamId)} · Innings {item.number}
          </option>)}
        </select>
      </label>
      <h2>{teamName(innings.teamId)} {innings.score.runs}/{innings.score.wickets}</h2>
      <p>{innings.score.overs} overs · Extras {Object.values(innings.extras).reduce((total, count) => total + count, 0)}
        {' '}({innings.extras.wide} wides, {innings.extras.no_ball} no-balls, {innings.extras.bye} byes, {innings.extras.leg_bye} leg byes)</p>
      <div className="scorecard-table" role="region" aria-label="Batting figures" tabIndex={0}>
        <table>
          <caption>Batting</caption>
          <thead><tr><th scope="col">Batter</th><th scope="col">Runs</th><th scope="col">Balls</th>
            <th scope="col">4s</th><th scope="col">6s</th><th scope="col">Strike rate</th></tr></thead>
          <tbody>{innings.batting.map(player => <tr key={player.id}>
            <th scope="row">{player.name}<small>{player.dismissal?.replaceAll('_', ' ') || (player.didBat ? 'Not out' : 'Did not bat')}</small></th>
            <td>{player.didBat ? player.runs : '—'}</td>
            <td>{player.didBat ? player.ballsFaced : '—'}</td>
            <td>{player.didBat ? player.fours : '—'}</td>
            <td>{player.didBat ? player.sixes : '—'}</td>
            <td>{player.ballsFaced ? (100 * player.runs / player.ballsFaced).toFixed(2) : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="scorecard-table" role="region" aria-label="Bowling figures" tabIndex={0}>
        <table>
          <caption>Bowling</caption>
          <thead><tr><th scope="col">Bowler</th><th scope="col">Overs</th><th scope="col">Runs</th>
            <th scope="col">Wickets</th><th scope="col">Economy</th></tr></thead>
          <tbody>{innings.bowling.map(player => <tr key={player.id}>
            <th scope="row">{player.name}</th>
            <td>{Math.floor(player.legalBalls / 6)}.{player.legalBalls % 6}</td>
            <td>{player.runs}</td><td>{player.wickets}</td>
            <td>{player.legalBalls ? (6 * player.runs / player.legalBalls).toFixed(2) : '—'}</td>
          </tr>)}
          {!innings.bowling.length && <tr><td colSpan={5}>Waiting for the first delivery.</td></tr>}</tbody>
        </table>
      </div>
    </>}
  </div>
}
