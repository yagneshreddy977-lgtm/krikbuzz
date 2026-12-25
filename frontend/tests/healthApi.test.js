import test from 'node:test'
import assert from 'node:assert/strict'
import { checkHealth } from '../src/api/healthApi.js'

test('recovers when Express comes back after a 502', async () => {
  const responses = [new Response(null, { status: 502 }), Response.json({ status: 'ok' })]
  assert.equal(await checkHealth(() => responses.shift(), 0), true)
  assert.equal(responses.length, 0)
})

test('stops retrying if the API stays offline', async () => {
  let calls = 0
  assert.equal(await checkHealth(() => {
    calls++
    throw new TypeError('Failed to fetch')
  }, 0), false)
  assert.equal(calls, 4)
})
