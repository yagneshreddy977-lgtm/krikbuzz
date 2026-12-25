import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatch, recordDelivery } from '../services/cricket/cricketScoring.js'
import { simulateDelivery } from '../services/cricket/simulateDelivery.js'

test('the simulator records thousands of deliveries without breaking scoring rules', () => {
  let seed = 571
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const config = {
    battingFirst: { id: 'a', playerIds: Array.from({ length: 11 }, (_, i) => 'a' + i) },
    bowlingFirst: { id: 'b', playerIds: Array.from({ length: 11 }, (_, i) => 'b' + i) },
    overs: 5
  }
  let match = createMatch(config)
  let completed = 0
  for (let index = 0; index < 3000; index++) {
    const delivery = recordDelivery(match, simulateDelivery(match, random))
    assert.ok(delivery.ball.scoreAfter.legalBalls <= 30)
    match = delivery.match
    if (match.result) {
      completed++
      match = createMatch(config)
    }
  }
  assert.ok(completed >= 40)
})
