import React, { useState } from 'react'
import { OverRunsChart } from './OverRunsChart.jsx'

const filters = [
  ['all', 'All balls'], ['boundary', 'Boundaries'], ['wicket', 'Wickets']
]

export function outcome(ball) {
  if (ball.isWicket) return 'wicket'
  if (ball.boundary) return 'boundary'
  if (ball.extraType) return 'extra'
  return 'ordinary'
}

function ballLabel(ball) {
  if (ball.isWicket) return 'W'
  if (ball.extraType === 'wide') return 'Wd'
  if (ball.extraType === 'no_ball') return 'Nb'
  return String(ball.runs + ball.extras)
}

export function RecentBallMarks({ balls }) {
  return <ol className="ball-strip" aria-label="Recent balls, oldest first">
    {[...balls].reverse().map(ball => <li key={ball.seq} className="ball-marker" data-outcome={outcome(ball)}
      aria-label={description(ball)} title={description(ball)}>{ballLabel(ball)}</li>)}
  </ol>
}

function description(ball) {
  return ball.commentary ?? (ball.isWicket ? 'Wicket' : (ball.runs + ball.extras) + ' runs')
}

function deliveryNumber(ball) {
  return ball.ball === null ? 'Over ' + ball.over : `${ball.over - 1}.${ball.ball}`
}

export function DeliveryOverview({ balls, session, match }) {
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const visible = filter === 'all' ? balls : balls.filter(ball => outcome(ball) === filter)
  const focused = visible.find(ball => ball.seq === selected) ?? visible[0]
  return <div className="overview-grid">
    <section className="delivery-feed surface" aria-labelledby="feed-heading">
      <div className="section-heading">
        <h2 id="feed-heading">Recent deliveries</h2>
        <p>Last {balls.length || 6} deliveries</p>
      </div>
      <div className="filter-list" role="group" aria-label="Filter deliveries">
        {filters.map(([key, label]) => <button key={key} type="button"
          aria-pressed={filter === key} onClick={() => { setFilter(key); setSelected(null) }}>{label}</button>)}
      </div>
      {visible.length ? <ol className="timeline">
        {visible.map(ball => <li key={ball.seq}>
          <button type="button" className="delivery-row" onClick={() => setSelected(current => current === ball.seq ? null : ball.seq)}
            aria-pressed={selected === ball.seq}>
            <span className="ball-time">{deliveryNumber(ball)}</span>
            <span className="ball-marker" data-outcome={outcome(ball)} aria-hidden="true">{ballLabel(ball)}</span>
            <span className="delivery-copy"><strong>{description(ball)}</strong><small>{ball.bowler} to {ball.batter}</small></span>
            <span className="delivery-score">{ball.scoreAfter.runs}/{ball.scoreAfter.wickets}</span>
            <span className="row-arrow" aria-hidden="true">›</span>
          </button>
          {selected === ball.seq && <div className="inline-delivery-detail">
            <p>Innings {ball.innings} · Ball {deliveryNumber(ball)}</p>
            <DeliveryFigures ball={ball} />
          </div>}
        </li>)}
      </ol> : <p className="empty-list" role="status">{balls.length ? 'None in the last six deliveries.' : 'Waiting for the first delivery.'}</p>}
    </section>
    <aside className="overview-side" aria-label="Match tools">
      <section className="surface quick-detail" id="delivery-detail" aria-labelledby="detail-heading">
        <h2 id="detail-heading">Delivery detail</h2>
        {focused ? <>
          <div className="detail-feature">
            <span className="ball-marker" data-outcome={outcome(focused)} aria-hidden="true">{ballLabel(focused)}</span>
            <div><strong>{description(focused)}</strong><p>Innings {focused.innings} · Ball {deliveryNumber(focused)}
              {focused.commentarySource === 'ai' ? ' · AI-assisted commentary' : ' · Score feed'}</p></div>
          </div>
          <DeliveryFigures ball={focused} />
        </> : <p>No deliveries to inspect.</p>}
        {balls.length > 0 && <RecentBallMarks balls={balls} />}
      </section>
      {match && <OverRunsChart key={match.cycle} match={match} />}
      <section className="surface prediction-callout">
        <h2>Call the next over</h2>
        <p>Pick the runs range before the first ball and earn points on the leaderboard.</p>
        <a className="primary-action" href={'#match/' + (match?.id ?? 'demo') + '/predictions'}>{session ? 'Make a prediction' : 'View predictions'} <span aria-hidden="true">↗</span></a>
      </section>
    </aside>
  </div>
}

function DeliveryFigures({ ball }) {
  return <dl className="detail-stats">
    <div><dt>Runs off bat</dt><dd>{ball.runs}</dd></div>
    <div><dt>Extras</dt><dd>{ball.extras}</dd></div>
    <div><dt>Score after</dt><dd>{ball.scoreAfter.runs}/{ball.scoreAfter.wickets}</dd></div>
  </dl>
}
