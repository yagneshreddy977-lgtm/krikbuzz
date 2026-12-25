import { Router } from 'express'
import { getMatches, getBalls, getScorecard, simulateMatch } from '../controllers/matchController.js'
import { requireUser, requireAdmin } from '../middlewares/authMiddleware.js'
import { preventCaching } from '../middlewares/preventCaching.js'
import { validateBallCursor } from '../validators/matchValidator.js'

export const matchRoutes = Router()

matchRoutes.post('/:id/simulate', requireUser, requireAdmin, simulateMatch)
matchRoutes.get('/', preventCaching, getMatches)
matchRoutes.get('/:id/balls', preventCaching, validateBallCursor, getBalls)
matchRoutes.get('/:id/scorecard', preventCaching, getScorecard)
