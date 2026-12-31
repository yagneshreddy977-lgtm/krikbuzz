import React, { useEffect, useRef, useState } from 'react'
import { usePageVisibility } from '../hooks/usePageVisibility.js'
import '../styles/predictionNotifications.css'

const awardId = ({ matchId, cycle, innings, over }) => `${matchId}:${cycle}:${innings}:${over}`

function readDismissed(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? [] } catch { return [] }
}

export function PredictionNotifications({ session }) {
  const storageKey = `krikbuzz-dismissed-awards:${session.user.id}`
  const dismissed = useRef(new Set())
  const [awards, setAwards] = useState([])
  const visible = usePageVisibility()

  function saveDismissed() {
    try { localStorage.setItem(storageKey, JSON.stringify([...dismissed.current])) } catch { /* Keep the in-memory state. */ }
  }

  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    let timer
    dismissed.current = new Set(readDismissed(storageKey))

    async function checkAwards() {
      let delay = 4000
      try {
        const response = await fetch('/api/auth/me/prediction-awards', {
          headers: { Authorization: 'Bearer ' + session.token },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)])
        })
        if (response.status === 401) return
        if (!response.ok) throw Error('Could not load prediction awards')
        const { awards: recent } = await response.json()
        if (controller.signal.aborted) return

        // Keep dismissals for the server's current window and pick up dismissals from other tabs.
        const known = new Set([...dismissed.current, ...readDismissed(storageKey)])
        dismissed.current = new Set(recent.map(awardId).filter(id => known.has(id)))
        if (known.size !== dismissed.current.size) saveDismissed()
        setAwards(recent.filter(award => !dismissed.current.has(awardId(award))))
      } catch {
        delay = 12000
      }
      if (!controller.signal.aborted) timer = setTimeout(checkAwards, delay)
    }

    void checkAwards()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [session.token, storageKey, visible])

  const award = awards[0]
  const title = award?.points === 10 ? 'Prediction won!' : 'Close prediction'

  function dismiss() {
    const id = awardId(award)
    dismissed.current = new Set([...dismissed.current, ...readDismissed(storageKey), id])
    saveDismissed()
    setAwards(current => current.filter(item => !dismissed.current.has(awardId(item))))
  }

  return <aside className="prediction-notifications" aria-label="Prediction notifications">
    <div className={award ? 'prediction-notification' : undefined}>
      <div role="status" aria-atomic="true">
        {award && <div className="prediction-notification-message">
          <strong>{title} <span>+{award.points} points</span></strong>
          <p>{award.teamA} vs {award.teamB} · Innings {award.innings}, over {award.over}</p>
        </div>}
      </div>
      {award && <>
        <button className="prediction-notification-dismiss" aria-label="Dismiss prediction notification" type="button"
          onClick={dismiss}>×</button>
        <div className="prediction-notification-actions">
          <a className="text-link" href={'/#match/' + encodeURIComponent(award.matchId) + '/predictions'}
            onClick={dismiss}>View predictions</a>
          {awards.length > 1 && <span>{awards.length - 1} more</span>}
        </div>
      </>}
    </div>
  </aside>
}
