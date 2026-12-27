const fast = { ball: 2200, over: 2200, innings: 2200, match: 2200 }
const realistic = { ball: 7_000, over: 20_000, innings: 50_000, match: 50_000 }

export function getDemoPacing(mode = process.env.DEMO_PACE) {
  return mode === 'realistic' ? realistic : fast
}

export function nextDeliveryPhase(match) {
  if (!match) return 'ball'
  if (match.result) return 'match'
  const innings = match.innings.at(-1)
  if (innings.number === 2 && innings.ballsBowled === 0) return 'innings'
  if (innings.legalBalls > 0 && innings.overBowlerId === null) return 'over'
  return 'ball'
}

export function nextDeliveryTime(phase, lastDeliveryAt) {
  if (!phase || !lastDeliveryAt || getDemoPacing() === fast) return null
  return { phase, at: new Date(new Date(lastDeliveryAt).getTime() + realistic[phase]).toISOString() }
}
