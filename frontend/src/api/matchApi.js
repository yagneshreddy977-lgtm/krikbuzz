export async function fetchDemoMatch(signal) {
  const response = await fetch('/api/matches', { signal })
  if (!response.ok) throw Error('Could not load the match')
  const { matches } = await response.json()
  return matches.find(match => match.id === 'demo') ?? null
}

export async function fetchRecentBalls(lastSeq, signal) {
  const since = Math.max(0, lastSeq - 6)
  const response = await fetch('/api/matches/demo/balls?since=' + since, { signal })
  if (!response.ok) throw Error('Could not load recent deliveries')
  const { balls } = await response.json()
  return balls.filter(ball => ball.seq <= lastSeq).reverse()
}

export async function fetchScorecard(matchId, signal) {
  const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/scorecard', { signal })
  if (!response.ok) throw Error('Could not load the scorecard')
  return response.json()
}
