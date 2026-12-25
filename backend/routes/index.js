import { Router } from 'express'
import { adminRoutes } from './adminRoutes.js'
import { authRoutes } from './authRoutes.js'
import { healthRoutes } from './healthRoutes.js'
import { matchRoutes } from './matchRoutes.js'
import { getDirectory } from '../controllers/directoryController.js'
import { preventCaching } from '../middlewares/preventCaching.js'

export const apiRoutes = Router()

apiRoutes.use('/auth', authRoutes)
apiRoutes.use('/admin', adminRoutes)
apiRoutes.use('/matches', matchRoutes)
apiRoutes.get('/directory', preventCaching, getDirectory)
apiRoutes.use(healthRoutes)
