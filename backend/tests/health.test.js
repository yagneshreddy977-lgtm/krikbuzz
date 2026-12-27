import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'

process.env.JWT_SECRET = randomBytes(48).toString('hex')
const { app } = await import('../app.js')

test('GET /api/health returns the required JSON', async t => {
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { status: 'ok' })
})

test('API routes distinguish wrong methods from missing paths', async t => {
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api`
  const cases = [
    ['GET', '/auth/login', 'POST, OPTIONS'],
    ['POST', '/health', 'GET, HEAD, OPTIONS'],
    ['PUT', '/matches/demo/predictions', 'GET, HEAD, POST, OPTIONS'],
    ['GET', '/matches/demo/simulate', 'POST, OPTIONS']
  ]
  for (const [method, path, allowed] of cases) {
    const response = await fetch(base + path, { method })
    assert.equal(response.status, 405)
    assert.equal(response.headers.get('Allow'), allowed)
    assert.deepEqual(await response.json(), { error: 'Method not allowed.' })
  }
  const options = await fetch(base + '/matches/demo/predictions', { method: 'OPTIONS' })
  assert.equal(options.status, 200)
  assert.equal(options.headers.get('Allow'), 'GET, HEAD, POST, OPTIONS')
  await options.text()
  const head = await fetch(base + '/health', { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
  const missing = await fetch(base + '/unknown/path')
  assert.equal(missing.status, 404)
  assert.deepEqual(await missing.json(), { error: 'API route not found.' })
})
