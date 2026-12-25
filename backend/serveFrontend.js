import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const build = new URL('../frontend/dist/', import.meta.url)

export function serveFrontend(app) {
  if (!existsSync(new URL('index.html', build))) {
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
}
