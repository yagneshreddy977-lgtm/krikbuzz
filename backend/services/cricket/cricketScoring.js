import { createInnings, scoreInnings, getInningsScore } from './scoreInnings.js'

export function createMatch({ battingFirst, bowlingFirst, overs = 20 }) {
  const teams = [battingFirst, bowlingFirst].map(copyTeam)
  const playerIds = teams.flatMap(team => team.playerIds)
  if (teams[0].id === teams[1].id || new Set(playerIds).size !== playerIds.length) {
    throw Error('Use distinct team and player IDs')
  }
  if (!Number.isInteger(overs) || overs < 1 || overs > 50) throw Error('Use 1 to 50 overs')
  return {
    teams, ballLimit: overs * 6, innings: [createInnings(1, ...teams)], result: null
  }
}

function copyTeam(team) {
  if (!team?.id || typeof team.id !== 'string' || !Array.isArray(team.playerIds)
    || team.playerIds.length < 2 || team.playerIds.length > 11
    || !team.playerIds.every(id => typeof id === 'string' && id)) {
    throw Error('Each team needs an ID and 2 to 11 player IDs')
  }
  return { id: team.id, playerIds: [...team.playerIds] }
}

export function recordDelivery(match, outcome) {
  if (match.result) throw Error('This match has already finished')
  const scored = scoreInnings(match.innings.at(-1), outcome, match.ballLimit)
  const { innings, ball, overResult } = scored
  const next = { ...match, innings: [...match.innings.slice(0, -1), innings] }

  if (innings.endReason) {
    if (innings.number === 1) {
      const [first, second] = match.teams
      next.innings.push(createInnings(2, second, first, innings.runs + 1))
    } else {
      next.result = getResult(next)
    }
  }

  return {
    match: next,
    // The ball keeps the score of the innings it was delivered in.
    ball: { ...ball, isWicket: Boolean(ball.dismissal), scoreAfter: getInningsScore(innings, match.ballLimit) },
    overResult,
    inningsEnded: innings.endReason,
    result: next.result
  }
}

function getResult(match) {
  const [first, chase] = match.innings
  if (chase.runs >= chase.target) {
    return { winnerId: chase.battingTeamId, by: 'wickets', margin: match.teams[1].playerIds.length - 1 - chase.wickets }
  }
  const margin = first.runs - chase.runs
  if (margin === 0) return { winnerId: null, by: 'tie', margin: 0 }
  return { winnerId: first.battingTeamId, by: 'runs', margin }
}
