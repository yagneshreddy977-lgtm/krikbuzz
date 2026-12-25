import { readDelivery } from './deliveryRules.js'

export function createInnings(number, battingTeam, bowlingTeam, target = null) {
  const [strikerId, nonStrikerId, ...waitingBatters] = battingTeam.playerIds
  return {
    number, battingTeamId: battingTeam.id, bowlingTeamId: bowlingTeam.id, target,
    runs: 0, wickets: 0, legalBalls: 0, ballsBowled: 0, overRuns: 0, endReason: null,
    strikerId, nonStrikerId, waitingBatters, overBowlerId: null, previousBowlerId: null, freeHit: false,
    extras: { wide: 0, no_ball: 0, bye: 0, leg_bye: 0 },
    batting: Object.fromEntries(battingTeam.playerIds.map(id => [
      id, { runs: 0, ballsFaced: 0, fours: 0, sixes: 0, dismissal: null }
    ])),
    bowling: Object.fromEntries(bowlingTeam.playerIds.map(id => [
      id, { legalBalls: 0, runs: 0, wickets: 0 }
    ]))
  }
}

export function scoreInnings(innings, outcome, ballLimit) {
  const delivery = readDelivery(innings, outcome)
  const next = structuredClone(innings)
  const batter = next.batting[next.strikerId]
  const bowler = next.bowling[delivery.bowlerId]
  const over = Math.floor(next.legalBalls / 6) + 1
  const ball = next.legalBalls % 6 + 1

  next.overBowlerId = delivery.bowlerId
  next.ballsBowled++
  next.runs += delivery.totalRuns
  next.overRuns += delivery.totalRuns
  batter.runs += delivery.batRuns
  if (delivery.extraType !== 'wide') batter.ballsFaced++
  if (delivery.boundary === 4) batter.fours++
  if (delivery.boundary === 6) batter.sixes++
  recordExtras(next, delivery)
  bowler.runs += delivery.bowlerRuns
  if (delivery.isLegal) {
    next.legalBalls++
    bowler.legalBalls++
  }
  if (delivery.changeEnds) swapEnds(next)
  if (delivery.dismissal) recordDismissal(next, bowler, delivery.dismissal)
  next.freeHit = delivery.extraType === 'no_ball' || (!delivery.isLegal && next.freeHit)
  next.endReason = getEndReason(next, ballLimit)

  const overEnded = delivery.isLegal && next.legalBalls % 6 === 0
  const overComplete = overEnded || Boolean(next.endReason)
  const overResult = overComplete ? { over, runs: next.overRuns } : null
  if (overEnded) {
    swapEnds(next)
    next.previousBowlerId = next.overBowlerId
    next.overBowlerId = null
    next.overRuns = 0
  }

  const { changeEnds, ...ballData } = delivery
  return {
    innings: next,
    ball: { ...ballData, innings: next.number, over, ball, batterId: innings.strikerId },
    overResult
  }
}

function recordExtras(innings, { extraType, extras }) {
  if (extraType === 'no_ball') {
    innings.extras.no_ball++
    innings.extras.bye += extras - 1
  } else if (extraType !== null) {
    innings.extras[extraType] += extras
  }
}

function recordDismissal(innings, bowler, { type, batterId }) {
  innings.wickets++
  innings.batting[batterId].dismissal = type
  if (type !== 'run_out') bowler.wickets++
  const end = innings.strikerId === batterId ? 'strikerId' : 'nonStrikerId'
  innings[end] = innings.waitingBatters.shift() ?? null
}

function swapEnds(innings) {
  const strikerId = innings.strikerId
  innings.strikerId = innings.nonStrikerId
  innings.nonStrikerId = strikerId
}

function getEndReason(innings, ballLimit) {
  if (innings.target !== null && innings.runs >= innings.target) return 'target_reached'
  if (!innings.strikerId || !innings.nonStrikerId) return 'all_out'
  if (innings.legalBalls === ballLimit) return 'overs_complete'
  return null
}

export function getInningsScore(innings, ballLimit) {
  const { runs, wickets, legalBalls, target } = innings
  const ballsRemaining = ballLimit - legalBalls
  const runsRequired = target === null ? null : Math.max(0, target - runs)
  return {
    runs, wickets, legalBalls, target, runsRequired, ballsRemaining,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    runRate: legalBalls > 0 ? roundRate(runs * 6 / legalBalls) : null,
    requiredRunRate: target !== null && !innings.endReason && ballsRemaining > 0
      ? roundRate(runsRequired * 6 / ballsRemaining) : null
  }
}

function roundRate(value) {
  return Number(value.toFixed(2))
}
