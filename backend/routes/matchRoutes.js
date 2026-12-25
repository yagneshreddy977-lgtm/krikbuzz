import { Router } from 'express'
import { simulateMatch } from '../controllers/matchController.js'
import { requireUser, requireAdmin } from '../middlewares/authMiddleware.js'

export const matchRoutes = Router()

matchRoutes.post('/:id/simulate', requireUser, requireAdmin, simulateMatch)
