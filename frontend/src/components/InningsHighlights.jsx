import React, { useEffect, useState } from 'react'
import { fetchInningsSummaries } from '../api/matchApi.js'
import { usePageVisibility } from '../hooks/usePageVisibility.js'

export function useInningsHighlights(matchId, cycle, endedSeq) {
  const [summaries, setSummaries] = useState([])
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const visible = usePageVisibility()

  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    let timer
    async function load() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
        const next = await fetchInningsSummaries(matchId, cycle, signal)
        if (controller.signal.aborted) return
        setSummaries(next)
        setError(false)
        if (next.some(summary => summary.pending)) timer = setTimeout(load, 2000)
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [matchId, cycle, endedSeq, retry, visible])

  return { summaries, error, retry: () => setRetry(value => value + 1) }
}

export function InningsHighlights({ summary }) {
  if (!summary) return null
  return <div className="innings-highlights">
    <h4>Innings highlights</h4>
    <p role="status">{summary.source === 'ai' ? 'AI-selected from the scorecard' : summary.highlights ?
      'From the scorecard' : 'Preparing the highlights…'}</p>
    {summary.highlights && <ul>{summary.highlights.map(line => <li key={line}>{line}</li>)}</ul>}
  </div>
}
