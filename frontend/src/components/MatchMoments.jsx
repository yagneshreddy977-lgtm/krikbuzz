import React from 'react'
import '../styles/matchMoments.css'

export function deliveryMoment(ball, teams, pickedTeamId) {
  const batting = teams[ball.innings - 1]
  if (!batting) return null
  const type = ball.isWicket ? 'wicket' : ball.boundary === 6 ? 'six' : ball.boundary === 4 ? 'four' : null
  if (!type) return null
  const benefited = ball.isWicket ? teams.find(team => team.id !== batting.id) : batting
  const mood = pickedTeamId ? pickedTeamId === benefited?.id ? 'cheer' : 'quiet' : 'neutral'
  const label = { wicket: 'Wicket', six: 'Six', four: 'Four' }[type]
  const detail = ball.isWicket ? benefited?.name + ' takes a wicket' : batting.name + ' hits a boundary'
  return { type, mood, label, detail }
}

export function pointsMoment(points) {
  return { type: 'points', mood: points === 10 ? 'cheer' : 'neutral',
    label: `+${points} pts`, detail: points === 10 ? 'Correct over prediction!' : 'Close prediction' }
}

export function winnerMoment(result, pickedTeam) {
  if (!result || !pickedTeam) return null
  if (!result.winnerId) return { type: 'result', mood: 'neutral', label: 'The match ended in a tie',
    detail: `You picked ${pickedTeam.name}. There was no winner this time.` }
  const correct = result.winnerId === pickedTeam.id
  return { type: 'result', mood: correct ? 'cheer' : 'quiet',
    label: correct ? 'You got it right!' : 'Good luck next time!',
    detail: correct ? `You picked ${pickedTeam.name} to win, and they did.` : `You picked ${pickedTeam.name}.` }
}

const marks = { four: '4', six: '6', wicket: 'W', points: '★', result: '✓' }
const particles = [
  [-25, -16, '#b88a24'], [-13, -24, '#278754'], [0, -26, '#d6a532'], [15, -23, '#2677ab'],
  [27, -13, '#2f975b'], [-24, 12, '#2677ab'], [0, 24, '#2f975b'], [24, 13, '#b88a24']
]

export function ScoreMoment({ moment }) {
  if (!moment) return null
  const { type, mood, label, detail } = moment
  return <div className="score-moment" data-kind={type} data-mood={mood}>
    <span className="score-moment-mark" aria-hidden="true">
      {type === 'result' && mood !== 'cheer' ? '–' : marks[type]}
      {mood === 'cheer' && type !== 'result' && particles.map(([x, y, color]) => <i key={x + ',' + y}
        style={{ '--burst-x': x + 'px', '--burst-y': y + 'px', '--burst-color': color }} />)}
    </span>
    <span><strong>{label}</strong><small>{detail}</small></span>
  </div>
}

export function WinnerPick({ match, pickedTeamId, onPick }) {
  if (match.result) return null
  return <div className="winner-pick" role="group" aria-label="Pick the match winner">
    <span>Pick a winner</span>
    {match.teams.map(team =>
      <button type="button" key={team.id} aria-pressed={team.id === pickedTeamId}
        onClick={() => onPick(team.id === pickedTeamId ? null : team.id)}>{team.name}</button>)}
  </div>
}
