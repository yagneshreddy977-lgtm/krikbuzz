import React, { useEffect, useState } from 'react'
import { fetchMatches } from '../api/matchApi.js'

const teamCodes = {
  india: 'IND', australia: 'AUS', england: 'ENG', 'south-africa': 'SA',
  'new-zealand': 'NZ', pakistan: 'PAK'
}
const photos = { demo: 'stadium-night.jpg', 'eng-sa': 'cricket-golden.jpg', 'nz-pak': 'cricket-twilight.jpg' }

export function matchPhoto(id) {
  return '/' + (photos[id] ?? 'stadium-night.jpg')
}

export function teamCode(team) {
  return teamCodes[team.id] ?? team.name.slice(0, 3).toUpperCase()
}

export function TeamMark({ team }) {
  return <span className="team-mark" data-team={team.id} aria-hidden="true">{teamCode(team)}</span>
}

function fixtureTime(match) {
  return new Date(match.scheduledAt).toLocaleString([], {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  })
}

export function MatchDirectory({ fixturesOnly }) {
  const [matches, setMatches] = useState(null)
  const [error, setError] = useState(false)
  const [filter, setFilter] = useState('all')
  useEffect(() => {
    const controller = new AbortController()
    let timer
    async function load() {
      try {
        const rows = await fetchMatches(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
        if (controller.signal.aborted) return
        setMatches(rows.filter(match => match.simulated))
        setError(false)
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 2500)
      }
    }
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [])
  const upcoming = (matches ?? []).filter(match => match.scheduledAt && !match.score)
    .sort((left, right) => new Date(left.scheduledAt) - new Date(right.scheduledAt))
  const playing = (matches ?? []).filter(match => match.score || !match.scheduledAt)
  const visible = playing.filter(match => filter === 'all' || (filter === 'live' ? match.score && !match.result : match.result))

  return <>
    <header className="directory-title">
      <div><h1>{fixturesOnly ? 'Fixtures' : 'Matches'}</h1>
        <p>{fixturesOnly ? 'Upcoming games in the cricket simulation.' : 'Live scores and upcoming games from the cricket simulation.'}</p>
      </div>
      {!fixturesOnly && <a className="directory-action" href="#fixtures">View fixtures <span aria-hidden="true">↗</span></a>}
    </header>
    {error && <p role="status" className="directory-notice">{matches ? 'Showing the last available scores.' : 'Could not load matches. Retrying…'}</p>}
    {!matches && !error && <p role="status" className="directory-notice">Loading matches…</p>}
    {matches && !fixturesOnly && <section aria-labelledby="live-matches">
      <div className="directory-section-title">
        <h2 id="live-matches">Match scores</h2>
        <div className="segment-control" aria-label="Filter matches">
          {['all', 'live', 'final'].map(option => <button key={option} type="button" aria-pressed={filter === option}
            onClick={() => setFilter(option)}>{option === 'all' ? 'All' : option === 'live' ? 'Live' : 'Final'}</button>)}
        </div>
      </div>
      {visible.length ? <div className="photo-match-grid">{visible.map(match => <MatchCard key={match.id} match={match} />)}</div>
        : <p className="directory-notice">No {filter === 'all' ? '' : filter + ' '}matches right now.</p>}
    </section>}
    {matches && <section className="fixtures-section" aria-labelledby="upcoming-matches">
      <div className="directory-section-title"><h2 id="upcoming-matches">Upcoming fixtures</h2></div>
      {upcoming.length ? <div className="fixture-list">{upcoming.map(match => <a href={'#match/' + match.id} key={match.id} className="fixture-row">
        <div className="fixture-marks">{match.teams.map(team => <TeamMark key={team.id} team={team} />)}</div>
        <div><strong>{match.teams.map(team => team.name).join(' vs ')}</strong><small>{match.overs} overs per side</small></div>
        <time dateTime={match.scheduledAt}>{fixtureTime(match)}</time>
        <span aria-hidden="true">↗</span>
      </a>)}</div> : <p className="directory-notice">No upcoming fixtures have been scheduled.</p>}
    </section>}
  </>
}

function MatchCard({ match }) {
  const winner = match.teams.find(team => team.id === match.result?.winnerId)
  const state = match.result ? 'Final' : match.score ? 'Live' : 'Starting'
  const context = match.result ? (winner ? winner.name + ' won' : 'Match tied') :
    match.score?.target != null ? `Need ${match.score.runsRequired} from ${match.score.ballsRemaining} balls` :
      match.score ? `Innings ${match.innings} of 2` : 'Waiting for the first ball'
  return <a className="photo-match" href={'#match/' + match.id + '/scorecard'} aria-label={'Open scorecard for ' + match.teams.map(team => team.name).join(' vs ')}>
    <div className="photo-match-image">
      <img src={matchPhoto(match.id)} alt="" />
      <span className="card-status" data-status={state}>{state}</span>
    </div>
    <div className="photo-match-body">
      {match.teams.map(team => {
        const score = match.inningsScores.find(innings => innings.teamId === team.id)
        return <div className="photo-match-team" key={team.id}>
          <TeamMark team={team} /><strong>{team.name}</strong>
          <div className="photo-team-score">{score ? <>{score.runs}/{score.wickets}<small>{score.overs} ov</small></> : '—'}</div>
        </div>
      })}
    </div>
    <div className="photo-match-footer"><span>{context}</span><strong>Scorecard <span aria-hidden="true">↗</span></strong></div>
  </a>
}

export function RosterDirectory({ view, selected }) {
  const [teams, setTeams] = useState(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [query, setQuery] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/directory', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) })
      .then(response => { if (!response.ok) throw Error('Directory unavailable'); return response.json() })
      .then(data => { if (!controller.signal.aborted) { setTeams(data.teams); setError(false) } })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [retry])

  const players = teams?.flatMap(team => team.players.map(player => ({ ...player, team }))) ?? []
  const team = view === 'teams' && teams?.find(item => item.id === selected)
  const player = view === 'players' && players.find(item => item.id === selected)
  const term = query.trim().toLowerCase()
  return <>
    {selected && <a className="back-to-matches" href={'#' + view}>← All {view}</a>}
    <header className="directory-title">
      <div><h1>{team?.name ?? player?.name ?? (view === 'teams' ? 'Teams' : 'Players')}</h1>
        <p>{team ? 'Simulation squad' : player ? player.team.name + ' · Simulation squad' :
          view === 'teams' ? 'Explore the squads in the simulation.' : 'Find a player by name or team.'}</p></div>
      {!selected && <label className="directory-search">Search {view}
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={'Search ' + view} />
      </label>}
    </header>
    {error && <p role="status" className="directory-notice">Could not load the directory. <button onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
    {!teams && !error && <p role="status" className="directory-notice">Loading the directory…</p>}
    {teams && selected && !team && !player && <p className="directory-notice">This entry could not be found.</p>}
    {player && <article className="directory-card player-profile">
      <span className="avatar avatar-large">{initials(player.name)}</span>
      <div><h2>{player.name}</h2><p>{player.team.name} squad</p><a className="text-link" href={'#teams/' + player.team.id}>View team roster ↗</a></div>
    </article>}
    {team && <PlayerList players={players.filter(item => item.team.id === team.id)} />}
    {teams && !selected && view === 'players' && <PlayerList players={players.filter(item =>
      (item.name + ' ' + item.team.name).toLowerCase().includes(term))} />}
    {teams && !selected && view === 'teams' && <div className="team-directory-grid">
      {teams.filter(item => item.name.toLowerCase().includes(term)).map(item => <a key={item.id} className="directory-card team-directory-card" href={'#teams/' + item.id}>
        <TeamMark team={item} /><h2>{item.name}</h2><p>{item.players.length} players</p><span aria-hidden="true">↗</span>
      </a>)}
      {!teams.some(item => item.name.toLowerCase().includes(term)) && <p className="directory-notice">No teams found.</p>}
    </div>}
  </>
}

function PlayerList({ players }) {
  return players.length ? <ul className="player-list">{players.map(player => <li key={player.id}>
    <a className="directory-card player-card" href={'#players/' + player.id}>
      <span className="avatar">{initials(player.name)}</span>
      <span><strong>{player.name}</strong><small>{player.team.name}</small></span>
      <span aria-hidden="true">↗</span>
    </a>
  </li>)}</ul> : <p className="directory-notice">No matching players.</p>
}

export function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => word[0].toUpperCase()).join('')
}
