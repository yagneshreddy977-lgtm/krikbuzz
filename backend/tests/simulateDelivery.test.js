import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatch, recordDelivery } from '../services/cricket/cricketScoring.js'
import { simulateDelivery } from '../services/cricket/simulateDelivery.js'
import { getDemoPacing, nextDeliveryPhase } from '../services/cricket/demoPacing.js'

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

test('viewing pace uses the right break through legal and illegal deliveries', () => {
  const pacing = getDemoPacing('realistic')
  assert.deepEqual(pacing, { ball: 7_000, over: 20_000, innings: 50_000, match: 50_000 })
  assert.deepEqual(getDemoPacing('fast'), { ball: 2200, over: 2200, innings: 2200, match: 2200 })
  let match = createMatch({
    battingFirst: { id: 'a', playerIds: ['a1', 'a2'] },
    bowlingFirst: { id: 'b', playerIds: ['b1', 'b2'] },
    overs: 2
  })
  const bowl = outcome => { match = recordDelivery(match, outcome).match }

  for (let ball = 0; ball < 6; ball++) bowl({ bowlerId: 'b1' })
  assert.equal(nextDeliveryPhase(match), 'over')
  bowl({ bowlerId: 'b2', extraType: 'wide', extras: 1 })
  assert.equal(nextDeliveryPhase(match), 'ball')
  for (let ball = 0; ball < 6; ball++) bowl({ bowlerId: 'b2' })
  assert.equal(nextDeliveryPhase(match), 'innings')
  bowl({ bowlerId: 'a1', extraType: 'no_ball', extras: 1 })
  assert.equal(nextDeliveryPhase(match), 'ball')
  bowl({ bowlerId: 'a1', batRuns: 1 })
  assert.equal(nextDeliveryPhase(match), 'match')
})
