import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import jwt from 'jsonwebtoken'

function signingKey() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET
  if (process.env.NODE_ENV === 'production' || !process.env.LOCALAPPDATA) {
    throw Error('Set JWT_SECRET before starting the API')
  }
  // Reuse the local key after a restart. Never store it in Git.
  const home = join(process.env.LOCALAPPDATA, 'Krikbuzz')
  mkdirSync(home, { recursive: true })
  const path = join(home, 'jwt.key')
  try {
    writeFileSync(path, randomBytes(48).toString('hex'), { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  return readFileSync(path, 'utf8')
}

const key = signingKey()
if (Buffer.byteLength(key) < 32) throw Error('JWT_SECRET must be at least 32 bytes')
const issuer = 'krikbuzz'
const audience = 'krikbuzz-live'
export const sessionDurationSeconds = 12 * 60 * 60

export function signToken(id) {
  return jwt.sign({}, key, { subject: id, issuer, audience, algorithm: 'HS256', expiresIn: sessionDurationSeconds })
}

export function verifyToken(token) {
  return jwt.verify(token, key, { issuer, audience, algorithms: ['HS256'] }).sub
}
