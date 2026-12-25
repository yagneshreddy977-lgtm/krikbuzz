import React, { useEffect, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'

function runLabel(runs) {
  return runs + (runs === 1 ? ' run' : ' runs')
}

export function OverRunsChart({ match }) {
  const [totals, setTotals] = useState(null)
  const [choice, setChoice] = useState(null)
  const [focusedOver, setFocusedOver] = useState(null)
  const [error, setError] = useState(false)
  const { id, cycle, lastSeq } = match

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4500)])
    fanRequest(id, 'overs', { signal }).then(next => {
      if (controller.signal.aborted) return
      setTotals(next)
      setError(false)
    }).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [id, lastSeq])

  const overs = totals && totals.cycle === cycle ? totals.overs : []
  const innings = [...new Set(overs.map(row => row.innings))]
  const selected = innings.includes(choice) ? choice : innings.at(-1)
  const displayed = overs.filter(row => row.innings === selected)
  const peak = Math.max(6, ...displayed.map(row => row.runs))
  const focused = displayed.find(row => row.over === focusedOver) ?? displayed.at(-1)
  const team = match.teams[selected - 1]?.name

  return <section className="surface over-chart" aria-labelledby="over-chart-title">
    <header className="section-heading">
      <h2 id="over-chart-title">Runs by over</h2>
      {innings.length > 1 && <select aria-label="Chart innings" value={selected} onChange={event => {
        setChoice(Number(event.target.value))
        setFocusedOver(null)
      }}>{innings.map(number => <option key={number} value={number}>
        {match.teams[number - 1]?.name} · Innings {number}
      </option>)}</select>}
    </header>
    {error && <p role="status">{totals ? 'Showing the last available figures.' : 'Waiting for over figures.'}</p>}
    {!displayed.length && !error && <p>{totals ? 'The chart starts with the first delivery.' : 'Loading over totals…'}</p>}
    {displayed.length > 0 && <>
      <ol className="over-bars" aria-label={team + ' runs by over'}>
        {Array.from({ length: match.overs }, (_, index) => {
          const over = index + 1
          const row = displayed.find(item => item.over === over)
          return <li key={over}>
            <button type="button" disabled={!row} aria-pressed={focused?.over === over}
              aria-label={row ? `Over ${over}: ${runLabel(row.runs)}` : `Over ${over}: yet to be bowled`}
              onClick={() => setFocusedOver(over)}>
              <span className="over-bar-track" aria-hidden="true">
                <span className="over-bar" style={{ height: row ? Math.max(3, row.runs * 100 / peak) + '%' : '0%' }} />
              </span>
              <span className="over-bar-label" aria-hidden="true">{over}</span>
            </button>
          </li>
        })}
      </ol>
      {focused && <p><strong>Over {focused.over} · {runLabel(focused.runs)}</strong>
        {' · '}{focused.wickets} {focused.wickets === 1 ? 'wicket' : 'wickets'} · {focused.legalBalls} legal {focused.legalBalls === 1 ? 'ball' : 'balls'}</p>}
    </>}
  </section>
}
