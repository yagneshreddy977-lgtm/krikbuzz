export const openingCycleSql = `COALESCE((
  SELECT CASE WHEN started_at IS NULL THEN cycle ELSE cycle + 1 END
  FROM match_cycles WHERE match_id = matches.id ORDER BY cycle DESC LIMIT 1
), 1)`

export async function readOpeningCycle(client, matchId) {
  const { rows: [match] } = await client.query(`SELECT ${openingCycleSql} AS cycle FROM matches WHERE id=$1`, [matchId])
  return match.cycle
}
