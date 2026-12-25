import pg from 'pg'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

function connection() {
  if (process.env.DATABASE_URL) return { connectionString: process.env.DATABASE_URL }
  if (process.env.NODE_ENV === 'production' || !process.env.LOCALAPPDATA) {
    throw Error('Set DATABASE_URL to connect to PostgreSQL')
  }
  const file = join(process.env.LOCALAPPDATA, 'Krikbuzz', 'pg17', 'credentials.json')
  return {
    host: '127.0.0.1', port: 55432, user: 'krikbuzz', database: 'krikbuzz',
    password: JSON.parse(readFileSync(file)).app
  }
}

export const pool = new pg.Pool({ ...connection(), max: 10, connectionTimeoutMillis: 5000 })
pool.on('error', error => console.error('Idle database connection closed', error.code))
