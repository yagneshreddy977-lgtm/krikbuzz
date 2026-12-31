import React, { useEffect, useId, useRef, useState } from 'react'
import { fetchMatches } from '../api/matchApi.js'
import { usePageVisibility } from '../hooks/usePageVisibility.js'
import { matchCentrePhoto, mobilePhotoMedia, timeUntilNextPhoto } from './matchCentrePhotos.js'
import { NotFoundPage } from './NotFoundPage.jsx'

const teamCodes = {
  india: 'IND', australia: 'AUS', england: 'ENG', 'south-africa': 'SA',
  'new-zealand': 'NZ', pakistan: 'PAK'
}
const flagCodes = {
  india: 'in', australia: 'au', england: 'gb-eng', 'south-africa': 'za',
  'new-zealand': 'nz', pakistan: 'pk'
}

export function teamCode(team) {
  return teamCodes[team.id] ?? team.name.slice(0, 3).toUpperCase()
}

export function TeamMark({ team }) {
  const code = flagCodes[team.id]
  return <span className="team-mark" aria-hidden="true">
    {code ? <img src={'/flags/' + code + '.svg'} alt="" width="48" height="36" /> : teamCode(team)}
  </span>
}

export function TeamFaceoff({ teams }) {
  return <div className="team-faceoff" aria-hidden="true">
    {teams.map((team, index) => <React.Fragment key={team.id}>
      {index === 1 && <span className="faceoff-vs">vs</span>}
      <TeamMark team={team} />
    </React.Fragment>)}
  </div>
}

function fixtureTime(match) {
  return new Date(match.scheduledAt).toLocaleString([], {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  })
}

export function MatchDirectory({ fixturesOnly }) {
  const [matches, setMatches] = useState(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const search = useRef(null)
  const visiblePage = usePageVisibility()
  useEffect(() => {
    if (!visiblePage) return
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
        if (!controller.signal.aborted) timer = setTimeout(load, 5000)
      }
    }
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [retry, visiblePage])
  const upcoming = (matches ?? []).filter(match => match.scheduledAt && !match.score)
    .sort((left, right) => new Date(left.scheduledAt) - new Date(right.scheduledAt))
  const playing = (matches ?? []).filter(match => match.score || !match.scheduledAt)
  const term = query.trim().toLowerCase()
  const matching = playing.filter(match => !term || match.teams.some(team =>
    [team.name.toLowerCase(), teamCode(team).toLowerCase()].some(value => value.includes(term))))
  const live = matching.filter(match => match.score && !match.result)
  const final = matching.filter(match => match.result)
  const visible = filter === 'live' ? live : filter === 'final' ? final : matching
  const featured = playing.filter(match => match.score && !match.result)

  return <div className={fixturesOnly ? undefined : 'matches-home'}>
    {fixturesOnly ? <header className="directory-title">
      <div><h1>Fixtures</h1><p>Upcoming games in the cricket simulation.</p></div>
    </header> : <MatchesHero matches={featured.length ? featured : playing.slice(0, 1)} loading={!matches && !error} error={error} />}
    {error && <div className="directory-retry">
      <p role="status" className="directory-notice">{matches ? 'Could not refresh matches. Showing the last available scores.' : 'Could not load matches.'}</p>
      <button type="button" className="secondary-button" onClick={() => setRetry(value => value + 1)}>Try again</button>
    </div>}
    {fixturesOnly && !matches && !error && <p role="status" className="directory-notice">Loading fixtures…</p>}
    {matches && !fixturesOnly && <section aria-labelledby="live-matches">
      <div className="directory-section-title home-match-toolbar">
        <h2 id="live-matches">Match scores</h2>
        <div className="match-controls">
          <input ref={search} aria-label="Search matches by team" type="search" placeholder="Find a team" value={query}
            onChange={event => setQuery(event.target.value)} />
          <div className="segment-control" role="group" aria-label="Filter matches">
            {[['all', 'All', matching.length], ['live', 'Live', live.length], ['final', 'Final', final.length]].map(([option, label, count]) =>
              <button key={option} type="button" aria-pressed={filter === option} onClick={() => setFilter(option)}>
                {label} <span className="filter-count" aria-hidden="true">{count}</span>
              </button>)}
          </div>
        </div>
      </div>
      <p className="visually-hidden" role="status">{(term || filter !== 'all') &&
        `${visible.length} ${visible.length === 1 ? 'match' : 'matches'} found.`}</p>
      {visible.length ? <div className="match-card-grid">{visible.map(match => <MatchCard key={match.id} match={match} />)}</div>
        : <div className="match-empty"><p>{term ? 'No matches fit your search and filter.' : 'No ' + (filter === 'all' ? '' : filter + ' ') + 'matches right now.'}</p>
          {(term || filter !== 'all') && <button type="button" className="secondary-button" onClick={() => {
            setQuery('')
            setFilter('all')
            search.current.focus()
          }}>Clear filters</button>}
          {filter === 'final' && !term && <p>Open a scorecard’s Archive to see completed demo matches.</p>}
        </div>}
    </section>}
    {matches && <section className="fixtures-section" aria-labelledby="upcoming-matches">
      <div className="directory-section-title">
        <h2 id="upcoming-matches">Upcoming fixtures</h2>
        {!fixturesOnly && <a className="text-link" href="#fixtures">View fixtures <span aria-hidden="true">↗</span></a>}
      </div>
      {upcoming.length ? <div className="fixture-list">{upcoming.map(match => <a href={'#match/' + match.id} key={match.id} className="fixture-row">
        <TeamFaceoff teams={match.teams} />
        <div><strong>{match.teams.map(team => team.name).join(' vs ')}</strong><small>{match.overs} overs per side</small></div>
        <time dateTime={match.scheduledAt}>{fixtureTime(match)}</time>
        <span aria-hidden="true">↗</span>
      </a>)}</div> : <p className="directory-notice">No upcoming fixtures have been scheduled.</p>}
    </section>}
  </div>
}

function matchStatus(match) {
  if (match.result) return 'Final'
  if (match.nextDelivery?.phase === 'innings') return 'Innings break'
  return match.score ? 'Live' : 'Starting'
}

function StatusBadge({ state }) {
  return <span className="card-status" data-status={state}>{state}</span>
}

function MatchesHero({ matches, loading, error }) {
  const [photo, setPhoto] = useState(() => matchCentrePhoto(new Date()))

  useEffect(() => {
    let timer
    function updatePhoto() {
      const now = new Date()
      setPhoto(matchCentrePhoto(now))
      timer = setTimeout(updatePhoto, timeUntilNextPhoto(now))
    }
    updatePhoto()
    return () => clearTimeout(timer)
  }, [])

  return <header className="matches-hero"
    style={{
      '--match-centre-position': photo.position,
      '--match-centre-mobile-position': photo.mobilePosition ?? photo.position
    }}>
    <picture className="matches-hero-photo" aria-hidden="true">
      <source media={mobilePhotoMedia} srcSet={photo.mobile} type="image/webp" />
      <img src={photo.wide} alt="" fetchPriority="high" />
    </picture>
    <div className="matches-intro">
      <p className="hero-kicker">Cricket simulation</p>
      <h1>Match <span>centre</span></h1>
      <p>Live scores, match stats and ball-by-ball commentary.</p>
      <a href="#fixtures" className="hero-fixtures">View fixtures <span aria-hidden="true">↗</span></a>
      {photo.source && <p className="hero-photo-credit"><a href={photo.source}>{photo.credit}</a></p>}
    </div>
    <FeaturedMatch matches={matches} loading={loading} error={error} />
  </header>
}

const featuredInterval = 6500

function FeaturedMatch({ matches, loading, error }) {
  const titleId = useId()
  const [selectedId, setSelectedId] = useState(null)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [selection, setSelection] = useState('')
  const index = Math.max(0, matches.findIndex(match => match.id === selectedId))
  const match = matches[index]
  const canRotate = matches.length > 1
  const nextId = canRotate ? matches[(index + 1) % matches.length].id : null

  useEffect(() => {
    if (!canRotate || paused || hovered || focused) return
    const timer = setTimeout(() => setSelectedId(nextId), featuredInterval)
    return () => clearTimeout(timer)
  }, [canRotate, paused, hovered, focused, nextId])

  function step(direction) {
    const next = matches[(index + direction + matches.length) % matches.length]
    setSelectedId(next.id)
    setSelection(next.teams.map(team => team.name).join(' vs '))
  }

  const score = match?.score
  const batting = match?.teams.find(team => team.id === match.battingTeamId)
  const winner = match?.teams.find(team => team.id === match.result?.winnerId)

  return <section className="featured-match" aria-labelledby={titleId}
    onFocus={() => setFocused(true)}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true) }}
    onPointerLeave={() => setHovered(false)}>
      <div className="featured-meta">
        <h2 id={titleId}>Featured match</h2>
        {match && <StatusBadge state={matchStatus(match)} />}
      </div>
      {match ? <>
        <div className="featured-matchup">
          <TeamFaceoff teams={match.teams} />
          <p>{match.teams.map(team => team.name).join(' vs ')}</p>
        </div>
        {score ? <>
          <div className="featured-score">
            <div className="featured-scoreline">
              <strong>{score.runs}<span>/{score.wickets}</span></strong>
              <span>{match.result ? (winner ? winner.name + ' won' : 'Match tied') : batting && batting.name + ' batting'}</span>
            </div>
            <dl className="featured-stats">
              <div><dt>Overs</dt><dd>{score.overs}<small> / {match.overs}</small></dd></div>
              <div><dt>Run rate</dt><dd>{score.runRate?.toFixed(2) ?? '—'}</dd></div>
            </dl>
          </div>
        </> : <p className="featured-placeholder">Waiting for the first ball</p>}
        <a className="featured-action" href={'#match/' + match.id}>
          Open match <span aria-hidden="true">↗</span>
        </a>
      </> : <p className="featured-placeholder" role="status">{loading ? 'Loading match data…' :
        error ? 'Featured scores are unavailable.' : 'No featured matches right now.'}</p>}
      <p className="visually-hidden" role="status">{selection}</p>
      {canRotate && <div className="featured-controls" role="group" aria-label="Featured match controls">
        <button type="button" onClick={() => setPaused(value => !value)}
          aria-label={paused ? 'Play featured matches' : 'Pause featured matches'}>{paused ? 'Play' : 'Pause'}</button>
        <div className="featured-pagination">
          <button type="button" onClick={() => step(-1)} aria-label="Previous featured match">←</button>
          <span>{index + 1} / {matches.length}</span>
          <button type="button" onClick={() => step(1)} aria-label="Next featured match">→</button>
        </div>
      </div>}
    </section>
}

function MatchCard({ match }) {
  const winner = match.teams.find(team => team.id === match.result?.winnerId)
  const state = matchStatus(match)
  const context = match.result ? (winner ? winner.name + ' won' : 'Match tied') :
    match.nextDelivery?.phase === 'innings' ? 'Innings break' :
    match.score?.target != null ? `Need ${match.score.runsRequired} from ${match.score.ballsRemaining} balls` :
      match.score ? `Innings ${match.innings} of 2` : 'Waiting for the first ball'
  return <a className="match-card" href={'#match/' + match.id + '/scorecard'}
    aria-describedby={'score-' + match.id}
    aria-label={'Open scorecard for ' + match.teams.map(team => team.name).join(' vs ')}>
    <div className="match-card-meta">
      <StatusBadge state={state} />
      <span>{match.overs} overs per side</span>
    </div>
    <div className="match-card-body" id={'score-' + match.id}>
      {match.teams.map(team => {
        const score = match.inningsScores?.find(innings => innings.teamId === team.id)
        return <div className="match-card-team" key={team.id}
          data-batting={state === 'Live' && match.battingTeamId === team.id || undefined}>
          <TeamMark team={team} />
          <strong>{team.name}</strong>
          <div className="match-team-score">
            <span>{score ? `${score.runs}/${score.wickets}` : '—'}</span>
            {score && <small>{score.overs} ov</small>}
          </div>
        </div>
      })}
    </div>
    <div className="match-card-footer"><span>{context}</span><strong>Scorecard <span aria-hidden="true">→</span></strong></div>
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
  if (teams && selected && !team && !player) {
    return <NotFoundPage title={view === 'teams' ? 'Team not found' : 'Player not found'} />
  }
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
