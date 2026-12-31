export function createViewerActivity({ now = Date.now, idleMs = 30_000 } = {}) {
  let recentVisitUntil = 0
  let connectedViewers = 0

  return {
    noteVisit() {
      recentVisitUntil = now() + idleMs
    },
    connect() {
      connectedViewers++
      return () => { connectedViewers-- }
    },
    isActive() {
      return connectedViewers > 0 || now() < recentVisitUntil
    }
  }
}

export const viewerActivity = createViewerActivity()
