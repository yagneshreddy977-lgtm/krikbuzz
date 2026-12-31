import React, { useEffect, useMemo, useRef, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'
import { fetchCommentaryPage, fetchCommentaryUpdates } from '../api/matchApi.js'
import { InningsHighlights, useInningsHighlights } from './InningsHighlights.jsx'
import { usePageVisibility } from '../hooks/usePageVisibility.js'
import '../styles/matchCommentary.css'

export function MatchCommentary({ match, liveDeliveries }) {
  const { id, cycle, teams } = match
  const [selected, setSelected] = useState('live')
  const [history, setHistory] = useState([])
  const finished = Boolean(match.result)

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5500)])
    fanRequest(id, 'history', { signal }).then(result => {
      if (!controller.signal.aborted) setHistory(result.history)
    }).catch(() => { /* The current match remains available. */ })
    return () => controller.abort()
  }, [id, cycle, finished])

  const completed = history.filter(game => game.cycle !== cycle && game.deliveriesAvailable !== false)
  const selectedMatch = selected === 'live' ? cycle : Number(selected)

  return <section className="match-commentary surface" aria-labelledby="commentary-heading">
    <header className="commentary-header">
      <h2 id="commentary-heading">Ball-by-ball commentary</h2>
      {(completed.length > 0 || selected !== 'live') && <label className="commentary-picker">
        <span>Match</span>
        <select value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="live">Current match</option>
          {selected !== 'live' && !completed.some(game => game.cycle === selectedMatch) &&
            <option value={selected}>Match {selectedMatch}</option>}
          {completed.map(game => <option key={game.cycle} value={game.cycle}>Match {game.cycle}</option>)}
        </select>
      </label>}
    </header>
    {selectedMatch === null ? <p className="commentary-status">Commentary starts with the first delivery.</p> :
      <CommentaryFeed key={selectedMatch} matchId={id} cycle={selectedMatch} teams={teams} liveDeliveries={liveDeliveries} />}
  </section>
}

function CommentaryFeed({ matchId, cycle, teams, liveDeliveries }) {
  const [saved, setSaved] = useState([])
  const [updates, setUpdates] = useState(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [expired, setExpired] = useState(false)
  const [retry, setRetry] = useState(0)
  const pendingSequences = useRef([])
  const visible = usePageVisibility()
  const endedSeq = liveDeliveries.find(ball => ball.cycle === cycle && ball.inningsEnded)?.seq
  const { summaries, error: summaryError, retry: retrySummaries } = useInningsHighlights(matchId, cycle, endedSeq)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      setLoading(true)
      setError(false)
      setExpired(false)
      try {
        let before = null
        do {
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6000)])
          const page = await fetchCommentaryPage(matchId, cycle, before, signal)
          if (controller.signal.aborted) return
          if (page.deliveriesExpired) {
            setSaved([])
            setExpired(true)
            return
          }
          const firstPage = before === null
          setSaved(current => firstPage ? page.balls : [...current, ...page.balls])
          before = page.nextBefore
        } while (before !== null)
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void load()
    return () => controller.abort()
  }, [matchId, cycle, retry])

  const deliveries = useMemo(() => {
    if (expired) return []
    const bySequence = new Map(liveDeliveries.filter(ball => ball.cycle === cycle).map(ball => [ball.seq, ball]))
    for (const ball of saved) {
      if (bySequence.get(ball.seq)?.commentarySource !== 'ai') bySequence.set(ball.seq, ball)
    }
    return [...bySequence.values()].sort((a, b) => b.seq - a.seq).map(ball => {
      const update = updates.get(ball.seq)
      return update && ball.commentarySource !== 'ai' ? { ...ball, ...update } : ball
    })
  }, [cycle, expired, liveDeliveries, saved, updates])

  useEffect(() => {
    pendingSequences.current = deliveries.filter(ball => ball.commentarySource === 'pending')
      .slice(0, 64).map(ball => ball.seq)
  }, [deliveries])

  const hasPending = deliveries.some(ball => ball.commentarySource === 'pending')
  useEffect(() => {
    if (!hasPending || !visible) return
    const controller = new AbortController()
    let timer

    async function refresh() {
      try {
        const sequences = pendingSequences.current
        if (!sequences.length) return
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)])
        const refreshed = await fetchCommentaryUpdates(matchId, signal, sequences)
        const ready = refreshed.filter(item => item.commentary && item.commentarySource !== 'pending')
        if (ready.length && !controller.signal.aborted) {
          setUpdates(current => new Map([...current, ...ready.map(item => [item.seq, item])]))
        }
      } catch { /* The saved commentary stays visible. */ }
      finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 3000)
      }
    }

    timer = setTimeout(refresh, 1200)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [hasPending, matchId, visible])

  const result = deliveries[0]?.result
  return <>
    {result && <p className="commentary-result">{resultLabel(result, teams)}</p>}
    {error && <div className="commentary-status">
      <p role="status">Some match commentary could not load.</p>
      <button className="secondary-button" type="button" onClick={() => setRetry(value => value + 1)}>Try again</button>
    </div>}
    {summaryError && <div className="commentary-status">
      <p role="status">Innings highlights could not load.</p>
      <button className="secondary-button" type="button" onClick={retrySummaries}>Retry highlights</button>
    </div>}
    {deliveries.length > 0 && <p className="commentary-count">{deliveries.length} {deliveries.length === 1 ? 'delivery' : 'deliveries'} · Newest first</p>}
    {[2, 1].map(innings => {
      const balls = deliveries.filter(ball => ball.innings === innings)
      if (!balls.length) return null
      const team = teams[innings - 1].name
      const latestScore = balls[0].scoreAfter
      return <section className="commentary-innings" key={innings} aria-labelledby={`commentary-innings-${innings}`}>
        <header>
          <h3 id={`commentary-innings-${innings}`}>{team} · {innings === 1 ? 'First innings' : 'Second innings'}</h3>
          <p>{latestScore.runs}/{latestScore.wickets} · {latestScore.overs} overs</p>
        </header>
        <InningsHighlights summary={summaries.find(summary => summary.innings === innings)} />
        <ol>
          {balls.map(ball => <li key={ball.seq} data-wicket={ball.isWicket || undefined}>
            <div className="commentary-delivery">
              <strong>{deliveryLabel(ball)}</strong>
              <span>{ball.commentarySource === 'ai' && 'AI-assisted · '}{ball.scoreAfter.runs}/{ball.scoreAfter.wickets}</span>
            </div>
            <p>{lineFor(ball)}</p>
          </li>)}
        </ol>
      </section>
    })}
    {loading && <p className="commentary-status" role="status">
      {deliveries.length ? 'Loading earlier deliveries…' : 'Loading match commentary…'}
    </p>}
    {!loading && !error && !deliveries.length && <p className="commentary-status">
      {expired ? 'Ball-by-ball commentary has expired. The final scorecard is in Match history.' : 'Waiting for the first delivery.'}
    </p>}
  </>
}

function deliveryLabel(ball) {
  if (ball.extraType === 'wide') return `Over ${ball.over} · Wide`
  if (ball.extraType === 'no_ball') return `Over ${ball.over} · No-ball`
  const label = ball.ball === null ? `Over ${ball.over}` : `Ball ${ball.over - 1}.${ball.ball}`
  return ball.isWicket ? label + ' · Wicket' : label
}

function lineFor(ball) {
  if (ball.commentarySource === 'ai') return ball.commentary
  const play = ball.commentary ?? (ball.isWicket ? 'Wicket' : `${ball.runs + ball.extras} runs`)
  return `${ball.bowler} to ${ball.batter}. ${play.replace(/[.!?]$/, '')}.`
}

function resultLabel(result, teams) {
  if (result.by === 'tie') return 'Match tied'
  const winner = teams.find(team => team.id === result.winnerId)?.name
  const unit = result.margin === 1 ? result.by.slice(0, -1) : result.by
  return `${winner} won by ${result.margin} ${unit}`
}
