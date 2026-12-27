export async function fetchMatches(signal) {
  const response = await fetch('/api/matches', { signal })
  if (!response.ok) throw Error('Could not load the match')
  const { matches } = await response.json()
  return matches
}

export async function fetchRecentBalls(matchId, lastSeq, signal) {
  const since = Math.max(0, lastSeq - 6)
  const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/balls?since=' + since, { signal })
  if (!response.ok) throw Error('Could not load recent deliveries')
  const { balls } = await response.json()
  return balls.filter(ball => ball.seq <= lastSeq).reverse()
}

export async function fetchScorecard(matchId, signal) {
  const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/scorecard', { signal })
  if (!response.ok) throw Error('Could not load the scorecard')
  return response.json()
}

export async function fetchCommentaryUpdates(matchId, signal, sequences = []) {
  const query = sequences.length ? '?' + new URLSearchParams({ sequences: sequences.join(',') }) : ''
  const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/commentary' + query, { signal })
  if (!response.ok) throw Error('Could not load commentary')
  return (await response.json()).updates
}

export async function fetchCommentaryPage(matchId, cycle, before, signal) {
  const query = before === null ? '' : '?' + new URLSearchParams({ before })
  const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/commentary/' + cycle + query, { signal })
  if (!response.ok) throw Error('Could not load the match commentary.')
  return response.json()
}

export async function fetchInningsSummaries(matchId, cycle, signal) {
  const response = await fetch('/api/matches/' + encodeURIComponent(matchId) + '/commentary/' + cycle + '/summaries', { signal })
  if (!response.ok) throw Error('Could not load innings highlights.')
  return (await response.json()).summaries
}
