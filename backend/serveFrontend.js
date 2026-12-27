import express from 'express'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { matchCentrePhoto, mobilePhotoMedia } from '../frontend/src/components/matchCentrePhotos.js'

const build = new URL('../frontend/dist/', import.meta.url)
const index = fileURLToPath(new URL('index.html', build))

export function serveFrontend(app) {
  if (!existsSync(index)) {
    throw Error('Frontend build is missing. Run npm run build first.')
  }
  app.get(['/', '/index.html'], async (_request, response) => {
    const template = await readFile(index, 'utf8')
    const photo = matchCentrePhoto(new Date())
    const preload = (href, media) => `<link rel="preload" as="image" type="image/webp" href="${href}" media="${media}" fetchpriority="high">`
    const photos = preload(photo.mobile, mobilePhotoMedia) + '\n' + preload(photo.wide, `not all and ${mobilePhotoMedia}`)
    response.type('html').set('Cache-Control', 'no-cache').send(template.replace('</head>', photos + '\n</head>'))
  })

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
