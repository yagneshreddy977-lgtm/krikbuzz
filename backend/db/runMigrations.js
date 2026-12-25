import { readdir, readFile } from 'node:fs/promises'
import { pool } from './databasePool.js'

const folder = new URL('./migrations/', import.meta.url)
const db = await pool.connect()
try {
  await db.query('BEGIN')
  // Only one server should apply migrations at a time.
  await db.query('SELECT pg_advisory_xact_lock(524182)')
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
  )`)
  for (const name of (await readdir(folder)).filter(n => n.endsWith('.sql')).sort()) {
    const result = await db.query('SELECT 1 FROM schema_migrations WHERE name=$1', [name])
    if (result.rowCount) continue
    await db.query(await readFile(new URL(name, folder), 'utf8'))
    await db.query('INSERT INTO schema_migrations(name) VALUES ($1)', [name])
    console.log('Applied', name)
  }
  await db.query('COMMIT')
  console.log('Database is up to date')
} catch (error) {
  await db.query('ROLLBACK')
  throw error
} finally {
  db.release()
  await pool.end()
}
