export function simulateDelivery(match, random = Math.random) {
  const innings = match.innings.at(-1)
  const fielding = match.teams.find(team => team.id === innings.bowlingTeamId)
  const bowlers = fielding.playerIds.slice(-5)
  const bowlerId = innings.overBowlerId ?? bowlers[Math.floor(innings.legalBalls / 6) % bowlers.length]
  const chance = random()

  if (chance < 0.04) return { bowlerId, extras: 1, extraType: 'wide' }
  if (chance < 0.055) return { bowlerId, extras: 1, extraType: 'no_ball' }
  if (chance < 0.08) return { bowlerId, extras: 1, extraType: 'bye' }
  if (chance < 0.13 && !innings.freeHit) {
    return { bowlerId, dismissal: { type: 'bowled', batterId: innings.strikerId } }
  }
  if (chance < 0.36) return { bowlerId }
  if (chance < 0.67) return { bowlerId, batRuns: 1 }
  if (chance < 0.80) {
    const runsNeeded = innings.target === null ? 2 : innings.target - innings.runs
    return { bowlerId, batRuns: Math.min(2, runsNeeded) }
  }
  const boundary = chance < 0.94 ? 4 : 6
  return { bowlerId, batRuns: boundary, boundary }
}
