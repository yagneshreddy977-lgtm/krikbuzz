import { Router } from 'express'
import { getMatches, getBalls, getScorecard, getOverTotals, getMatchHistory, getCycleDeliveries, simulateMatch } from '../controllers/matchController.js'
import { getPredictionWindow, getLeaderboard, getFanPredictions, postPrediction } from '../controllers/predictionController.js'
import { getChat, sendChat } from '../controllers/chatController.js'
import { getChatModeration, postChatModeration } from '../controllers/moderationController.js'
import { requireUser, requireAdmin } from '../middlewares/authMiddleware.js'
import { preventCaching } from '../middlewares/preventCaching.js'
import { validateBallCursor } from '../validators/matchValidator.js'

export const matchRoutes = Router()

matchRoutes.post('/:id/simulate', requireUser, requireAdmin, simulateMatch)
matchRoutes.get('/', preventCaching, getMatches)
matchRoutes.get('/:id/balls', preventCaching, validateBallCursor, getBalls)
matchRoutes.get('/:id/scorecard', preventCaching, getScorecard)
matchRoutes.get('/:id/overs', preventCaching, getOverTotals)
matchRoutes.get('/:id/history', preventCaching, getMatchHistory)
matchRoutes.get('/:id/history/:cycle/balls', preventCaching, getCycleDeliveries)
matchRoutes.get('/:id/predictions', preventCaching, getPredictionWindow)
matchRoutes.get('/:id/predictions/mine', preventCaching, requireUser, getFanPredictions)
matchRoutes.post('/:id/predictions', preventCaching, requireUser, postPrediction)
matchRoutes.get('/:id/leaderboard', preventCaching, getLeaderboard)
matchRoutes.get('/:id/chat', preventCaching, getChat)
matchRoutes.post('/:id/chat', preventCaching, requireUser, sendChat)
matchRoutes.get('/:id/chat/moderation', preventCaching, requireUser, requireAdmin, getChatModeration)
matchRoutes.post('/:id/chat/moderation', preventCaching, requireUser, requireAdmin, postChatModeration)
