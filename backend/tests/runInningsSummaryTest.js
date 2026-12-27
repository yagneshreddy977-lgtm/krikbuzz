import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { pool } from '../db/databasePool.js'

if (process.env.NODE_ENV === 'production') throw Error('Use a development database')
const schema = 'innings_summary_test_' + randomBytes(8).toString('hex')
const env = { ...process.env, PGOPTIONS: `-c search_path=${schema}`, INNINGS_SUMMARY_TEST_SCHEMA: schema }

async function run(args) {
  const child = spawn(process.execPath, args, { env, stdio: 'inherit', windowsHide: true })
  const [code] = await once(child, 'exit')
  if (code !== 0) throw Error('Innings summary test step failed')
}

try {
  await pool.query(`CREATE SCHEMA ${schema}`)
  await run(['--input-type=module', '-e', `
    const { pool } = await import('./backend/db/databasePool.js')
    const { rows: [{ schema }] } = await pool.query('SELECT current_schema() AS schema')
    if (schema !== process.env.INNINGS_SUMMARY_TEST_SCHEMA) throw Error('Test schema is unavailable')
    await import('./backend/db/runMigrations.js')
  `])
  await run(['backend/tests/inningsSummaryIntegrationTest.js'])
} finally {
  try { await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`) } finally { await pool.end() }
}
