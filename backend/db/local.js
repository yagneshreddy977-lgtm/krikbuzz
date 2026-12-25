import { initdb, pg_ctl } from '@embedded-postgres/windows-x64'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import pg from 'pg'

// Keep live database files outside the synced project folder.
const home = join(process.env.LOCALAPPDATA, 'Krikbuzz', 'pg17')
const data = join(home, 'data')
const secrets = join(home, 'credentials.json')
const action = process.argv[2] || 'start'
function run(file, args) {
  execFileSync(file, args, { windowsHide: true, stdio: ['ignore','inherit','inherit'] })
}
if (action === 'stop') {
  run(pg_ctl, ['stop','-D',data,'-m','fast','-w'])
} else {
  mkdirSync(home, { recursive: true })
  const key = () => randomBytes(32).toString('hex')
  if (!existsSync(secrets)) {
    writeFileSync(secrets, JSON.stringify({ admin: key(), app: key() }), { flag: 'wx' })
  }
  const { admin, app } = JSON.parse(readFileSync(secrets))
  if (!existsSync(join(data, 'PG_VERSION'))) {
    const passwordFile = join(home, 'init-' + key())
    writeFileSync(passwordFile, admin, { flag: 'wx' })
    try {
      run(initdb, ['-D',data,'-U','postgres','--auth=scram-sha-256','--pwfile',passwordFile,'-E','UTF8','--locale=C'])
    } finally {
      unlinkSync(passwordFile)
    }
  }
  if (!existsSync(join(data, 'postmaster.pid'))) {
    run(pg_ctl, ['start','-D',data,'-l',join(home,'postgres.log'),'-o','-p 55432 -h 127.0.0.1','-w'])
  }
  const client = new pg.Client({ host: '127.0.0.1', port: 55432, database: 'postgres', user: 'postgres', password: admin })
  await client.connect()
  try {
    if (!(await client.query("SELECT 1 FROM pg_roles WHERE rolname='krikbuzz'")).rowCount) {
      // Only a generated hex password is used in this utility statement.
      if (!/^[a-f0-9]{64}$/.test(app)) throw Error('Invalid local password')
      await client.query("CREATE ROLE krikbuzz LOGIN PASSWORD '" + app + "'")
    }
    if (!(await client.query("SELECT 1 FROM pg_database WHERE datname='krikbuzz'")).rowCount) {
      await client.query('CREATE DATABASE krikbuzz OWNER krikbuzz')
    }
    console.log('Local PostgreSQL is ready on 127.0.0.1:55432')
  } finally {
    await client.end()
  }
}
