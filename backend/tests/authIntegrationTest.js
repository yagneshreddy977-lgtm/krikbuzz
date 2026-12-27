import { randomUUID, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { pool } from '../db/databasePool.js'

if (process.env.NODE_ENV === 'production') throw Error('Use a development database')
process.env.JWT_SECRET = randomBytes(48).toString('hex')
const { app } = await import('../app.js')
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/api'
const email = randomUUID() + '@example.invalid'
const password = randomBytes(20).toString('hex')
const details = { name: ' Test fan ', email, password, role: 'admin' }
async function request(path, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(base + path, {
    headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined
  })
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie') }
}

try {
  const ready = await request('/ready')
  assert.equal(ready.status, 200)
  assert.deepEqual(ready.data, { status: 'ok' })
  const malformed = await fetch(base + '/auth/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{'
  })
  assert.equal(malformed.status, 400)
  assert.deepEqual(await malformed.json(), { error: 'Invalid request body.' })

  for (const invalid of [{email:'bad'}, {name:' '}, {password:'short'}, {password:'🔥'.repeat(19)}]) {
    assert.equal((await request('/auth/signup', { ...details, ...invalid })).status, 400)
  }
  const results = await Promise.all([
    request('/auth/signup', details),
    request('/auth/signup', { ...details, email: email.toUpperCase() })
  ])
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409])
  const { user, token } = results.find(r => r.status === 201).data
  assert.deepEqual(user, { name:'Test fan', email, id:user.id, role:'fan' })
  assert.ok(token)
  const { rows: [stored] } = await pool.query('SELECT password_hash FROM users WHERE id=$1', [user.id])
  assert.match(stored.password_hash, /^\$2[aby]\$12\$/)
  console.log('Signup, duplicate email, password storage and fan role passed')

  const login = await request('/auth/login', { email, password })
  assert.equal(login.status, 200)
  assert.deepEqual(login.data.user, user)
  const wrong = await request('/auth/login', { email, password: 'wrong' })
  assert.equal(wrong.status, 401)
  assert.deepEqual(wrong.data, { error: 'Incorrect email or password.' })
  const missing = await request('/auth/login', { email: 'missing-' + email, password: 'short' })
  assert.equal(missing.status, 401)
  assert.deepEqual(missing.data, { error: 'No account found for this email. Create an account first.' })
  assert.equal((await request('/auth/me')).status, 401)
  assert.equal((await request('/auth/me', null, token + 'x')).status, 401)
  assert.deepEqual((await request('/auth/me', null, login.data.token)).data.user, user)
  console.log('Login and bearer token checks passed')

  const signupCookie = results.find(result => result.status === 201).cookie
  assert.match(login.cookie, /HttpOnly/i)
  assert.match(login.cookie, /SameSite=Strict/i)
  assert.match(login.cookie, /Path=\/api\/auth\/session/i)
  assert.match(login.cookie, /Max-Age=43200/i)
  assert.match(signupCookie, /HttpOnly/i)
  const sessionPath = base + '/auth/session'
  const cookie = login.cookie.split(';')[0]
  const getSession = header => fetch(sessionPath, { headers: header ? { Cookie: header } : {} })
  assert.equal((await getSession()).status, 204)
  const restored = await getSession(cookie)
  assert.equal(restored.status, 200)
  assert.match(restored.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await restored.json(), login.data)
  const invalidCookie = await getSession(cookie + 'x')
  assert.equal(invalidCookie.status, 204)
  assert.match(invalidCookie.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/i)
  assert.equal((await fetch(base + '/auth/me', { headers: { Cookie: cookie } })).status, 401)
  const stopped = await fetch(sessionPath, { method: 'DELETE', headers: { Cookie: cookie } })
  assert.equal(stopped.status, 204)
  assert.match(stopped.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/i)
  console.log('Browser session restores and clears while protected routes still require Bearer auth')

  const simulate = '/matches/demo/simulate'
  assert.equal((await request(simulate, {})).status, 401)
  assert.equal((await request(simulate, {role:'admin'}, token)).status, 403)
  assert.equal((await request('/admin/status', null, token)).status, 403)
  // Change only the test account. Verify role changes with the same token.
  await pool.query("UPDATE users SET role='admin' WHERE id=$1 AND email=$2", [user.id,email])
  assert.equal((await request('/admin/status', null, token)).status, 200)
  assert.equal((await request('/matches/missing-match/simulate', {}, token)).status, 404)
  await pool.query("UPDATE users SET role='fan' WHERE id=$1", [user.id])
  assert.equal((await request('/admin/status', null, token)).status, 403)
  console.log('Admin access and immediate role removal passed')

  let status
  for (let i = 0; i < 21; i++) status = (await request('/auth/login', {})).status
  assert.equal(status, 429)
  console.log('Authentication rate limit passed')
} finally {
  server.close()
  await pool.query('DELETE FROM users WHERE email=$1', [email])
  await pool.end()
}
