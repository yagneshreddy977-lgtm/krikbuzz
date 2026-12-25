import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatch, recordDelivery } from '../services/cricket/cricketScoring.js'

const teams = {
  battingFirst: { id: 'india', playerIds: ['a1', 'a2', 'a3'] },
  bowlingFirst: { id: 'australia', playerIds: ['b1', 'b2', 'b3'] }
}

function play(match, bowlerId, outcomes) {
  let delivery
  for (const outcome of outcomes) {
    delivery = recordDelivery(match, { bowlerId, ...outcome })
    match = delivery.match
  }
  return delivery
}

test('score legal balls, extras, boundaries and strike rotation', () => {
  const start = createMatch(teams)
  const wide = play(start, 'b1', [{ extras: 1, extraType: 'wide' }])
  assert.deepEqual(wide.ball.scoreAfter, {
    runs: 1, wickets: 0, legalBalls: 0, overs: '0.0', runRate: null,
    target: null, runsRequired: null, requiredRunRate: null, ballsRemaining: 120
  })
  const noBall = play(wide.match, 'b1', [{ batRuns: 4, extras: 1, extraType: 'no_ball', boundary: 4 }])
  assert.equal(noBall.ball.ball, 1)
  assert.equal(noBall.match.innings[0].strikerId, 'a1')
  const second = play(noBall.match, 'b1', [
    { batRuns: 1 }, { extras: 1, extraType: 'leg_bye' }
  ])
  const firstInnings = second.match.innings[0]
  assert.equal(firstInnings.strikerId, 'a1')
  assert.equal(firstInnings.ballsBowled, 4)
  assert.deepEqual(firstInnings.bowling.b1, { legalBalls: 2, runs: 7, wickets: 0 })
  assert.deepEqual(firstInnings.batting.a1, { runs: 5, ballsFaced: 2, fours: 1, sixes: 0, dismissal: null })
  assert.equal(firstInnings.batting.a2.ballsFaced, 1)
  assert.equal(second.ball.scoreAfter.runRate, 24)
  assert.equal(start.innings[0].runs, 0)
})

test('rotate twice after a single on the sixth ball and total the over', () => {
  const start = createMatch(teams)
  const delivery = play(start, 'b1', [
    {}, {}, {}, {}, {}, { extraType: 'wide', extras: 2 }, { batRuns: 1 }
  ])
  assert.deepEqual(delivery.overResult, { over: 1, runs: 3 })
  assert.equal(delivery.ball.batterId, 'a2')
  assert.equal(delivery.match.innings[0].strikerId, 'a2')
  assert.equal(delivery.ball.scoreAfter.overs, '1.0')
  assert.throws(() => play(delivery.match, 'b1', [{}]), /different bowler/)
  assert.equal(play(delivery.match, 'b2', [{}]).ball.over, 2)
})

test('calculate run rate from 63 legal balls at 10.3 overs', () => {
  let match = createMatch(teams)
  for (let over = 0; over < 10; over++) {
    match = play(match, over % 2 === 0 ? 'b1' : 'b2', [
      { batRuns: 4, boundary: 4 }, { batRuns: 4, boundary: 4 }, {}, {}, {}, {}
    ]).match
  }
  const delivery = play(match, 'b1', [{ batRuns: 4, boundary: 4 }, { batRuns: 1 }, {}])
  assert.equal(delivery.ball.scoreAfter.runs, 85)
  assert.equal(delivery.ball.scoreAfter.legalBalls, 63)
  assert.equal(delivery.ball.scoreAfter.overs, '10.3')
  assert.equal(delivery.ball.scoreAfter.runRate, 8.1)
})

test('apply a free hit across a wide and score a non-striker run out', () => {
  const start = createMatch(teams)
  const { match } = play(start, 'b1', [{ extraType: 'no_ball', extras: 1 }, { extraType: 'wide', extras: 1 }])
  assert.throws(() => play(match, 'b1', [{ dismissal: { type: 'bowled', batterId: 'a1' } }]), /dismissal/)
  const delivery = play(match, 'b1', [{ batRuns: 1, dismissal: { type: 'run_out', batterId: 'a2' } }])
  const innings = delivery.match.innings[0]
  assert.equal(delivery.ball.scoreAfter.wickets, 1)
  assert.equal(innings.bowling.b1.wickets, 0)
  assert.equal(innings.strikerId, 'a3')
  assert.equal(innings.nonStrikerId, 'a1')
  assert.equal(innings.freeHit, false)
  const caught = play(delivery.match, 'b1', [{ dismissal: { type: 'caught', batterId: 'a3' } }])
  assert.equal(caught.inningsEnded, 'all_out')
  assert.equal(caught.match.innings[0].bowling.b1.wickets, 1)
  assert.deepEqual(caught.overResult, { over: 1, runs: 3 })
  assert.equal(caught.match.innings[1].target, 4)
  assert.equal(caught.match.innings[1].strikerId, 'b1')
})

test('start the chase at the over limit and end it on a winning wide', () => {
  const first = play(createMatch({ ...teams, overs: 1 }), 'b1', [{ batRuns: 1 }, {}, {}, {}, {}, {}])
  assert.equal(first.inningsEnded, 'overs_complete')
  assert.equal(first.ball.innings, 1)
  const chase = play(first.match, 'a1', [{ batRuns: 1 }])
  assert.equal(chase.ball.scoreAfter.target, 2)
  assert.equal(chase.ball.scoreAfter.requiredRunRate, 1.2)
  const won = play(chase.match, 'a1', [{ extraType: 'wide', extras: 1 }])
  assert.equal(won.inningsEnded, 'target_reached')
  assert.equal(won.ball.scoreAfter.legalBalls, 1)
  assert.equal(won.ball.scoreAfter.runsRequired, 0)
  assert.deepEqual(won.result, { winnerId: 'australia', by: 'wickets', margin: 2 })
  assert.throws(() => play(won.match, 'a1', [{}]), /finished/)
})

test('finish tied and losing chases at the over limit', () => {
  const first = play(createMatch({ ...teams, overs: 1 }), 'b1', [{ batRuns: 2 }, {}, {}, {}, {}, {}])
  const tied = play(first.match, 'a1', [{ batRuns: 2 }, {}, {}, {}, {}, {}])
  assert.deepEqual(tied.result, { winnerId: null, by: 'tie', margin: 0 })
  assert.equal(tied.ball.scoreAfter.requiredRunRate, null)
  const lost = play(first.match, 'a1', [{ batRuns: 1 }, {}, {}, {}, {}, {}])
  assert.deepEqual(lost.result, { winnerId: 'india', by: 'runs', margin: 1 })
})

test('reject inconsistent delivery data without changing a score', () => {
  const start = createMatch(teams)
  for (const outcome of [
    { batRuns: -1 },
    { batRuns: 4, boundary: 6 },
    { batRuns: 1, extraType: 'wide', extras: 1 },
    { extraType: 'bye', extras: 0 },
    { dismissal: { type: 'lbw', batterId: 'a2' } }
  ]) {
    assert.throws(() => play(start, 'b1', [outcome]))
  }
  assert.throws(() => play(start, 'a1', [{}]), /fielding team/)
  assert.equal(start.innings[0].runs, 0)
  assert.equal(start.innings[0].legalBalls, 0)
})
