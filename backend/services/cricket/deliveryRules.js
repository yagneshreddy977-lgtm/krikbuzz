const extraTypes = [null, 'wide', 'no_ball', 'bye', 'leg_bye']
const dismissalTypes = ['bowled', 'caught', 'lbw', 'stumped', 'hit_wicket', 'run_out']

export function readDelivery(innings, {
  bowlerId, batRuns = 0, extras = 0, extraType = null, boundary = null, dismissal = null
}) {
  if (!Object.hasOwn(innings.bowling, bowlerId)) throw Error('Select a bowler from the fielding team')
  if (innings.overBowlerId && innings.overBowlerId !== bowlerId) throw Error('Keep the same bowler during an over')
  if (!innings.overBowlerId && innings.previousBowlerId === bowlerId) throw Error('Use a different bowler for the next over')

  if (![batRuns, extras].every(value => Number.isSafeInteger(value) && value >= 0)
    || !Number.isSafeInteger(batRuns + extras)
    || !extraTypes.includes(extraType)
    || ((extras === 0) !== (extraType === null))
    || (extraType !== null && extraType !== 'no_ball' && batRuns > 0)
    || (extraType === 'no_ball' && batRuns > 0 && extras !== 1)) {
    throw Error('Invalid runs or extras')
  }
  if (boundary !== null && (![4, 6].includes(boundary) || boundary !== batRuns)) {
    throw Error('A batting boundary must match the runs off the bat')
  }

  const isLegal = extraType !== 'wide' && extraType !== 'no_ball'
  if (dismissal) validateDismissal(innings, dismissal, { extraType, batRuns, extras, boundary })

  const totalRuns = batRuns + extras
  const penalty = isLegal ? 0 : 1
  const bowlerRuns = batRuns + (extraType === 'wide' ? extras : penalty)

  return {
    bowlerId, batRuns, extras, extraType, boundary, dismissal, isLegal, totalRuns, bowlerRuns,
    // Boundaries and automatic penalties do not swap the batters.
    changeEnds: boundary === null && (totalRuns - penalty) % 2 === 1
  }
}

function validateDismissal(innings, { type, batterId }, { extraType, batRuns, extras, boundary }) {
  if (!dismissalTypes.includes(type) || ![innings.strikerId, innings.nonStrikerId].includes(batterId)) {
    throw Error('Invalid dismissal')
  }
  if (type === 'run_out') {
    if (boundary !== null) throw Error('A run out cannot also be a boundary')
    return
  }
  const possibleOnWide = type === 'stumped' || type === 'hit_wicket'
  if (batterId !== innings.strikerId || innings.freeHit || extraType === 'no_ball' || batRuns > 0
    || (extraType === 'wide' ? !possibleOnWide || extras !== 1 : extras > 0)) {
    throw Error('That dismissal cannot occur on this delivery')
  }
}
