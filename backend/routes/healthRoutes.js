import { Router } from 'express'
import { getHealth, getReadiness } from '../controllers/healthController.js'
import { preventCaching } from '../middlewares/preventCaching.js'

export const healthRoutes = Router()

healthRoutes.get('/health', preventCaching, getHealth)
healthRoutes.get('/ready', preventCaching, getReadiness)
