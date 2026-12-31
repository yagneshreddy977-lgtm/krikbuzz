import React, { useCallback, useEffect, useState } from 'react'
import { fetchMatches } from '../api/matchApi.js'
import { connectMatchSocket } from '../api/matchSocket.js'
import { usePageVisibility } from '../hooks/usePageVisibility.js'
import '../styles/winnerCelebrations.css'

const displayTime = 2400
const recentResultTime = 60_000
const colors = ['#ffd465', '#fff1b6', '#5ee5ae', '#32ae79', '#ffffff', '#9ce0ff']
const confetti = Array.from({ length: 64 }, (_, index) => ({
  '--x': `${(index * 37 + 11) % 100}%`,
  '--drift': `${(index * 53) % 190 - 95}px`,
  '--spin': `${360 + (index * 107) % 900}deg`,
  '--fall-time': `${1250 + (index * 67) % 620}ms`,
  '--start': `${(index * 29) % 400}ms`,
  '--color': colors[(index + Math.floor(index / 6)) % colors.length]
}))

function WatchWinnerPick({ matchId, pick, onSettlement }) {
  const visible = usePageVisibility()
  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    let disconnect
    let retry
    let settled = false

    function settle(team, result, at) {
      if (settled || controller.signal.aborted) return
      settled = true
      disconnect?.()
      const wonRecently = result?.winnerId === pick.teamId && Date.now() - Date.parse(at) < recentResultTime
      onSettlement(matchId, pick, wonRecently ? team.name : null)
    }

    async function watch() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4500)])
        const match = (await fetchMatches(signal)).find(item => item.id === matchId)
        if (controller.signal.aborted) return
        const team = match?.teams.find(item => item.id === pick.teamId)
        if (!team || match.cycle !== pick.cycle) return settle()
        if (match.result) return settle(team, match.result, match.lastDeliveryAt)

        disconnect = connectMatchSocket({
          matchId, since: match.lastSeq, onStatus() {},
          onBall(ball) {
            if (ball.cycle > pick.cycle) settle()
            else if (ball.cycle === pick.cycle && ball.result) settle(team, ball.result, ball.createdAt)
          }
        })
      } catch {
        if (!controller.signal.aborted) retry = setTimeout(watch, 2000)
      }
    }

    void watch()
    return () => {
      controller.abort()
      clearTimeout(retry)
      disconnect?.()
    }
  }, [matchId, pick, onSettlement, visible])

  return null
}

export function WinnerCelebrations({ picks, onPickChange }) {
  const [wins, setWins] = useState([])
  const win = wins[0]
  const onSettlement = useCallback((matchId, pick, teamName) => {
    onPickChange(matchId, { ...pick, settled: true })
    if (teamName) {
      setWins(current => [...current, { id: `${matchId}:${pick.cycle}`, teamName }])
    }
  }, [onPickChange])

  useEffect(() => {
    if (!win) return
    const timer = setTimeout(() => setWins(current => current.slice(1)), displayTime)
    return () => clearTimeout(timer)
  }, [win])

  const message = win && `You won your match prediction! You picked ${win.teamName}, and they won.`
  return <>
    {Object.entries(picks).map(([matchId, pick]) => pick && !pick.settled && <WatchWinnerPick
      key={matchId} matchId={matchId} pick={pick} onSettlement={onSettlement} />)}
    <div className="visually-hidden" role="status" aria-atomic="true">{message}</div>
    {win && <div className="winner-celebration" key={win.id} aria-hidden="true"
      style={{ '--celebration-time': `${displayTime}ms` }}>
      <div className="winner-celebration-confetti">
        {confetti.map((style, index) => <i key={index} style={style} />)}
      </div>
      <div className="winner-celebration-card">
        <span className="winner-celebration-star">★</span>
        <strong>You won your match prediction!</strong>
        <p>You picked {win.teamName}, and they won.</p>
      </div>
    </div>}
  </>
}
