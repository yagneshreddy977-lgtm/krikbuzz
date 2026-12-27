export const buckets = ['0-5', '6-10', '11+']

export function predictionWindow(state, openingCycle) {
  if (!state || state.match.result) return { cycle: openingCycle, innings: 1, over: 1 }
  const innings = state.match.innings.at(-1)
  // The first delivery locks an over even when it is a wide or no-ball.
  const over = Math.floor(innings.legalBalls / 6) + (innings.overBowlerId ? 2 : 1)
  if (over * 6 <= state.match.ballLimit) return { cycle: state.cycle, innings: innings.number, over }
  if (innings.number === 1) return { cycle: state.cycle, innings: 2, over: 1 }
  return null
}

export function runsBucket(runs) {
  return runs < 6 ? buckets[0] : runs < 11 ? buckets[1] : buckets[2]
}
