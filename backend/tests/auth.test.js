import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { hashPassword, matchesPassword } from '../utils/passwordUtils.js'
import { validateSignup } from '../validators/authValidator.js'

process.env.JWT_SECRET = randomBytes(48).toString('hex')
const { signToken, verifyToken } = await import('../utils/jwtUtils.js')

test('only accepted fields reach signup', () => {
  const req = { body: { email: ' A@EXAMPLE.COM ', name: ' A ', password: 'password1', role: 'admin' } }
  validateSignup(req, {}, () => {})
  assert.deepEqual(req.credentials, { email: 'a@example.com', name: 'A', password: 'password1' })
})

test('passwords are hashed and a missing user cannot log in', async () => {
  const hash = await hashPassword('example password')
  assert.notEqual(hash, 'example password')
  assert.equal(await matchesPassword('example password', hash), true)
  assert.equal(await matchesPassword('unused', null), false)
})

test('tokens identify the user and reject changed signatures', () => {
  const token = signToken('sample')
  assert.equal(verifyToken(token), 'sample')
  assert.throws(() => verifyToken(token + 'x'))
})
