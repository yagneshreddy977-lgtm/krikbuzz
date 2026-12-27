import assert from 'node:assert/strict'
import test from 'node:test'
import { modelAvailable, modelText } from '../services/ai/modelClient.js'

test('uses the fallback after a 429 and reserves it for eligible calls', async t => {
  t.mock.property(process, 'env', {
    ...process.env, AI_API_KEY: 'test-token', AI_BASE_URL: 'http://127.0.0.1/v1',
    AI_MODEL: 'quota-test-primary', AI_FALLBACK_MODEL: 'quota-test-backup'
  })
  const requested = []
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    const { model } = JSON.parse(body)
    requested.push(model)
    return model === 'quota-test-primary'
      ? new Response('{}', { status: 429, headers: { 'Retry-After': '90' } })
      : Response.json({ choices: [{ message: { content: 'ALLOW' } }] })
  })

  assert.equal(await modelText('Moderate', { message: 'Good bowling' }), 'ALLOW')
  assert.deepEqual(requested, ['quota-test-primary', 'quota-test-backup'])
  assert.equal(modelAvailable(), true)
  assert.equal(modelAvailable({ allowFallback: false }), false)
  assert.equal(await modelText('Summarize', {}, { allowFallback: false }), null)
  assert.equal(await modelText('Moderate', { message: 'Good batting' }), 'ALLOW')
  assert.deepEqual(requested, ['quota-test-primary', 'quota-test-backup', 'quota-test-backup'])
})
