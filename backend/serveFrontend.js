import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const build = new URL('../frontend/dist/', import.meta.url)
const index = fileURLToPath(new URL('index.html', build))

export function serveFrontend(app) {
  if (!existsSync(index)) {
    throw Error('Frontend build is missing. Run npm run build first.')
  }

  // Vite gives compiled assets content hashes. Keep the entry page revalidatable.
  app.use('/assets', express.static(fileURLToPath(new URL('assets/', build)), {
    maxAge: '1y',
    immutable: true,
    index: false
  }))
  app.use(express.static(fileURLToPath(build), {
    setHeaders(response) {
      response.setHeader('Cache-Control', 'no-cache')
    }
  }))
  app.get(/.*/, (request, response, next) => {
    if (request.path.startsWith('/assets/') || !request.get('Accept')?.includes('text/html')) return next()
    response.status(404).sendFile(index, { headers: { 'Cache-Control': 'no-cache' } })
  })
}
