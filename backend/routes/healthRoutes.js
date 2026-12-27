import { Router } from 'express'
import { getHealth, getReadiness } from '../controllers/healthController.js'
import { preventCaching } from '../middlewares/preventCaching.js'
import { registerApiRoute } from './registerApiRoute.js'

export const healthRoutes = Router()

registerApiRoute(healthRoutes, '/health', { get: [preventCaching, getHealth] })
registerApiRoute(healthRoutes, '/ready', { get: [preventCaching, getReadiness] })
