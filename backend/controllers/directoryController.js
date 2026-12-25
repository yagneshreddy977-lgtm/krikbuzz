export async function getDirectory(_req, res) {
  const { pool } = await import('../db/databasePool.js')
  const { rows: teams } = await pool.query(`SELECT teams.id, teams.name,
    COALESCE(jsonb_agg(jsonb_build_object('id', players.id, 'name', players.name)
      ORDER BY players.id) FILTER (WHERE players.id IS NOT NULL), '[]'::jsonb) AS players
    FROM teams LEFT JOIN players ON players.team_id = teams.id GROUP BY teams.id ORDER BY teams.name`)
  res.json({ teams })
}
