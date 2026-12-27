import { modelText } from './modelClient.js'

const examples = {
  wicket: 'Wicket',
  wide: 'Wide',
  no_ball: 'No-ball',
  bye: 'One bye',
  leg_bye: 'One leg bye',
  four: 'Four',
  six: 'Six',
  dot: 'Dot ball',
  runs: 'Two runs'
}
const outcomes = Object.keys(examples)

export async function chooseCommentaryStyles() {
  const candidates = outcomes.map(outcome => commentaryOptions(examples[outcome], '<bowler>', '<batter>'))
  const reply = await modelText(
    'Choose the clearest ball-by-ball cricket commentary style for each outcome. Reply with only a JSON array containing one index per outcome in order. Use 1 for the first candidate, 2 for the second, or 3 for the third. Do not add facts or write new lines.',
    { candidates }, { timeout: 10_000, maxTokens: candidates.length * 4 + 24 }
  )
  if (!reply) return null
  let choices
  try {
    const json = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(reply)?.[1] ?? reply
    choices = JSON.parse(json)
  } catch {
    return null
  }
  if (!Array.isArray(choices) || choices.length !== outcomes.length) return null
  const styles = Object.fromEntries(outcomes.map((outcome, index) => [outcome, choices[index]]))
  return validCommentaryStyles(styles) ? styles : null
}

export function validCommentaryStyles(styles) {
  return Boolean(styles && outcomes.every(outcome => [1, 2, 3].includes(styles[outcome])))
}

export function renderCommentary(ball, styles) {
  const outcome = ball.is_wicket ? 'wicket' :
    ball.extra_type ?? (ball.boundary === 4 ? 'four' : ball.boundary === 6 ? 'six' : ball.bat_runs === 0 ? 'dot' : 'runs')
  const play = describePlay(ball, outcome)
  return commentaryOptions(play, ball.bowler, ball.batter)[styles[outcome] - 1]
}

function commentaryOptions(play, bowler, batter) {
  return [
    `${bowler} to ${batter}. ${play}.`,
    `${play}. ${batter} faced ${bowler}.`,
    `${batter} faces ${bowler}: ${play.toLowerCase()}.`
  ]
}

function describePlay(ball, outcome) {
  const total = ball.bat_runs + ball.extras
  if (outcome === 'wicket' && total) return 'Wicket, ' + total + (total === 1 ? ' run also scored' : ' runs also scored')
  if ((outcome === 'wide' || outcome === 'no_ball') && total > 1) return examples[outcome] + ', ' + total + ' total runs'
  if (outcome === 'bye' || outcome === 'leg_bye') {
    return total === 1 ? examples[outcome] : total + (outcome === 'bye' ? ' byes' : ' leg byes')
  }
  if (outcome === 'runs') return total === 1 ? 'One run' : total + ' runs'
  return examples[outcome]
}
