const ownerKey = ownerId => `krikbuzz-winner:${ownerId}:`

export function readWinnerPicks(ownerId) {
  const picks = Object.create(null)
  const prefix = ownerKey(ownerId)
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (!key?.startsWith(prefix)) continue
      try {
        const pick = JSON.parse(localStorage.getItem(key))
        if (Number.isSafeInteger(pick?.cycle) && typeof pick.teamId === 'string') {
          picks[key.slice(prefix.length)] = pick
        }
      } catch { /* Skip malformed saved picks. */ }
    }
  } catch { /* Picks still work while the site is open if browser storage is blocked. */ }
  return picks
}

export function storeWinnerPick(ownerId, matchId, pick) {
  const key = ownerKey(ownerId) + matchId
  try {
    if (pick) localStorage.setItem(key, JSON.stringify(pick))
    else localStorage.removeItem(key)
  } catch { /* The pick is still available in memory. */ }
}
