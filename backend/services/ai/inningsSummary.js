import { modelText } from './modelClient.js'

export function summaryOptions(facts) {
  const overs = `${Math.floor(facts.legal_balls / 6)}.${facts.legal_balls % 6}`
  const score = `${facts.team} finished on ${facts.runs}/${facts.wickets} after ${overs} overs.`
  const candidates = []
  if (facts.top_batter) {
    const { name, runs, balls } = facts.top_batter
    candidates.push({ id: 'batting', text: `${name} scored ${quantity(runs, 'run')} from ${quantity(balls, 'ball')}.` })
  }
  if (facts.best_over) {
    candidates.push({ id: 'over', text: `Over ${facts.best_over.number} produced ${quantity(facts.best_over.runs, 'run')}.` })
  }
  candidates.push(
    { id: 'boundaries', text: `The innings included ${quantity(facts.fours, 'four')} and ${quantity(facts.sixes, 'six', 'sixes')}.` },
    { id: 'extras', text: `Extras contributed ${quantity(facts.extras, 'run')}.` }
  )
  return { score, candidates }
}

function quantity(value, singular, plural = singular + 's') {
  return `${value} ${value === 1 ? singular : plural}`
}

export function scorecardSummary({ score, candidates }) {
  return { source: 'scorecard', highlights: [score, ...candidates.slice(0, 2).map(item => item.text)] }
}

export async function chooseInningsHighlights({ score, candidates }, model = modelText) {
  const reply = await model(
    'Choose the two most informative cricket highlights to follow this innings score. Reply only with a JSON array of two distinct IDs from the supplied candidates, in the order they should appear. Do not write new text or change any facts.',
    { score, candidates }, { timeout: 7000, maxTokens: 80, allowFallback: false }
  )
  if (typeof reply !== 'string') return null
  let ids
  try {
    const json = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(reply)?.[1] ?? reply
    ids = JSON.parse(json)
  } catch { return null }
  if (!Array.isArray(ids) || ids.length !== 2 || ids[0] === ids[1]) return null
  const selected = ids.map(id => candidates.find(item => item.id === id))
  if (selected.some(item => !item)) return null
  return { source: 'ai', highlights: [score, ...selected.map(item => item.text)] }
}
