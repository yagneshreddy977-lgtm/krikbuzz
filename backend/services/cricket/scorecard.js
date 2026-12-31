import { getInningsScore } from './scoreInnings.js'

export function scorecardInnings(match, names) {
  return match.innings.map(innings => {
    const battingTeam = match.teams.find(team => team.id === innings.battingTeamId)
    return {
      number: innings.number,
      teamId: innings.battingTeamId,
      ended: Boolean(innings.endReason),
      score: getInningsScore(innings, match.ballLimit),
      extras: innings.extras,
      batting: battingTeam.playerIds.map(id => ({
        id, name: names[id] ?? 'Unknown player', ...innings.batting[id],
        didBat: !innings.waitingBatters.includes(id)
      })),
      bowling: Object.entries(innings.bowling)
        .filter(([, player]) => player.legalBalls || player.runs || player.wickets)
        .map(([id, player]) => ({ id, name: names[id] ?? 'Unknown player', ...player }))
    }
  })
}
