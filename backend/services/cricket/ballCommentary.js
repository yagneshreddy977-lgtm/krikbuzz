export function describeDelivery(ball) {
  const { runs, extras, extraType } = ball
  if (ball.isWicket) {
    const dismissal = ball.dismissal?.type?.replaceAll('_', ' ')
    return dismissal ? 'Wicket (' + dismissal + ')' : 'Wicket'
  }
  if (extraType === 'wide') return extras === 1 ? 'Wide' : extras + ' wides'
  if (extraType === 'no_ball') return runs + extras === 1 ? 'No-ball' : 'No-ball, ' + (runs + extras) + ' total runs'
  if (ball.boundary === 6) return 'Six'
  if (ball.boundary === 4) return 'Four'
  if (extraType === 'bye' || extraType === 'leg_bye') {
    const label = extraType === 'bye' ? 'bye' : 'leg bye'
    return extras + ' ' + label + (extras === 1 ? '' : 's')
  }
  if (runs === 0) return 'Dot ball'
  return runs === 1 ? '1 run' : runs + ' runs'
}
