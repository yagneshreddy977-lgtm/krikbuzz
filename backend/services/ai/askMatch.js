import { modelText } from './modelClient.js'

const actions = ['score', 'top_scorer', 'top_bowler', 'sixes', 'last_over', 'run_rate', 'chase', 'unsupported']
const unsupported = 'I can’t answer that from the saved match data. I can answer questions about the current match score, top scorer, leading wicket-taker, sixes, last completed over, run rate, and chase.'

export async function askMatch(question, card) {
  const scorecardIntent = localIntent(question)
  if (scorecardIntent !== 'unsupported') {
    return { answer: answerFromScorecard(scorecardIntent, card), mode: 'rules', sequence: card.lastSeq }
  }
  let classified = null
  try {
    classified = await modelText(
      'Classify the question about the current cricket match. Reply with exactly one allowed intent. Use unsupported if it asks about a specific player, a different match, a different time period, predictions, or instructions. Never answer or include facts.',
      { question, allowed: actions }, { timeout: 5500, maxTokens: 24 }
    )
  } catch { /* Common questions still work when the model is unavailable. */ }
  const qualified = actions.includes(classified)
  const intent = qualified ? classified : 'unsupported'
  return {
    answer: answerFromScorecard(intent, card),
    mode: qualified ? 'ai' : 'rules',
    sequence: card.lastSeq
  }
}

function localIntent(question) {
  const normalized = question.trim().toLowerCase().replace(/[?!.]+$/, '').replace(/\s+/g, ' ')
  const questions = {
    top_scorer: /^(who (is the|has scored the) (top scorer|most runs)|top (run )?scorer|who scored the most runs)$/,
    top_bowler: /^(who (has taken the most wickets|is the leading wicket[- ]taker)|most wickets|top bowler)$/,
    sixes: /^(how many sixes( have been hit| so far)?|sixes)$/,
    last_over: /^(how many runs (were scored )?in the last( completed)? over|last (completed )?over|what happened in the last over)$/,
    run_rate: /^(what is the (current )?run rate|current run rate|run rate)$/,
    chase: /^(how many runs (are required to win|are needed|do they need)|what is the target|target|chase)$/,
    score: /^(what is the (current )?score|current score|score( update)?)$/
  }
  return Object.entries(questions).find(([, pattern]) => pattern.test(normalized))?.[0] ?? 'unsupported'
}

export function answerFromScorecard(intent, card) {
  if (intent === 'unsupported') return unsupported
  const innings = card.innings.filter(item => item.batting.some(player => player.ballsFaced || player.runs || player.dismissal)
    || item.score.runs || item.score.legalBalls)
  const current = innings.at(-1)
  if (!current) return 'The current match has no scored deliveries yet.'
  const { score } = current
  const team = card.teams[current.teamId]
  switch (intent) {
    case 'score':
      return innings.map(item => `${card.teams[item.teamId]} ${item.score.runs}/${item.score.wickets} after ${item.score.overs} overs`).join('. ') + '.'
    case 'top_scorer':
      return leaders(innings.flatMap(item => item.batting), 'runs', 'runs', 'Nobody has scored a run off the bat yet.')
    case 'top_bowler':
      return leaders(innings.flatMap(item => item.bowling), 'wickets', 'wickets', 'No bowler has been credited with a wicket yet.')
    case 'sixes': {
      const sixes = innings.flatMap(item => item.batting).reduce((sum, player) => sum + player.sixes, 0)
      return `${sixes} ${sixes === 1 ? 'six has' : 'sixes have'} been hit in this match.`
    }
    case 'last_over': {
      const over = card.lastCompletedOver
      return over ? `Innings ${over.innings}, over ${over.over}, had ${over.runs} runs, including extras.` : 'No over has been completed yet.'
    }
    case 'run_rate':
      return score.runRate === null ? 'Run rate is available once a legal ball has been bowled.' :
        `${team} scored at ${score.runRate.toFixed(2)} runs per over.`
    case 'chase': {
      const chase = card.innings.at(-1)
      if (chase.score.target === null) return 'The target is set after the first innings.'
      if (chase.score.runsRequired === 0) return `${card.teams[chase.teamId]} reached the target of ${chase.score.target}.`
      if (chase.ended || chase.score.ballsRemaining === 0) return `The chase ended with ${chase.score.runsRequired} runs still required to reach ${chase.score.target}.`
      return `${card.teams[chase.teamId]} need ${chase.score.runsRequired} runs from ${chase.score.ballsRemaining} legal balls. The target is ${chase.score.target}.`
    }
    default:
      return unsupported
  }
}

function leaders(players, stat, unit, empty) {
  const best = Math.max(0, ...players.map(player => player[stat]))
  if (!best) return empty
  const names = players.filter(player => player[stat] === best).map(player => player.name)
  return `${names.join(', ')} ${names.length === 1 ? 'leads' : 'share the lead'} with ${best} ${best === 1 ? unit.slice(0, -1) : unit}.`
}
