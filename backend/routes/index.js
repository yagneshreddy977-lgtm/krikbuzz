import { Router } from 'express'
import { adminRoutes } from './adminRoutes.js'
import { authRoutes } from './authRoutes.js'
import { healthRoutes } from './healthRoutes.js'
import { matchRoutes } from './matchRoutes.js'
import { getDirectory } from '../controllers/directoryController.js'
import { preventCaching } from '../middlewares/preventCaching.js'
import { registerApiRoute } from './registerApiRoute.js'

export const apiRoutes = Router()

apiRoutes.use('/auth', authRoutes)
apiRoutes.use('/admin', adminRoutes)
apiRoutes.use('/matches', matchRoutes)
registerApiRoute(apiRoutes, '/directory', { get: [preventCaching, getDirectory] })
apiRoutes.use(healthRoutes)
apiRoutes.use(preventCaching, (_req, res) => res.status(404).json({ error: 'API route not found.' }))
