import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { getMatches, getBalls, getCommentary, getCommentaryFeed, getInningsSummaries, getScorecard, getOverTotals, getMatchHistory, getCycleDeliveries, simulateMatch } from '../controllers/matchController.js'
import { answerQuestion } from '../controllers/askController.js'
import { getPredictionWindow, getLeaderboard, getFanPredictions, postPrediction } from '../controllers/predictionController.js'
import { getChat, sendChat } from '../controllers/chatController.js'
import { getChatModeration, postChatModeration } from '../controllers/moderationController.js'
import { requireUser, requireAdmin } from '../middlewares/authMiddleware.js'
import { preventCaching } from '../middlewares/preventCaching.js'
import { validateBallCursor } from '../validators/matchValidator.js'
import { registerApiRoute } from './registerApiRoute.js'

export const matchRoutes = Router()
const askLimit = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-8',
  legacyHeaders: false, message: { error: 'Too many questions. Try again in a minute.' } })
const chatAttemptLimit = rateLimit({ windowMs: 10_000, limit: 8, keyGenerator: req => req.user.id,
  standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many chat attempts. Try again shortly.' } })

registerApiRoute(matchRoutes, '/:id/simulate', { post: [requireUser, requireAdmin, simulateMatch] })
registerApiRoute(matchRoutes, '/', { get: [preventCaching, getMatches] })
registerApiRoute(matchRoutes, '/:id/balls', { get: [preventCaching, validateBallCursor, getBalls] })
registerApiRoute(matchRoutes, '/:id/commentary', { get: [preventCaching, validateBallCursor, getCommentary] })
registerApiRoute(matchRoutes, '/:id/commentary/:cycle', { get: [preventCaching, getCommentaryFeed] })
registerApiRoute(matchRoutes, '/:id/commentary/:cycle/summaries', { get: [preventCaching, getInningsSummaries] })
registerApiRoute(matchRoutes, '/:id/ask', { post: [preventCaching, askLimit, answerQuestion] })
registerApiRoute(matchRoutes, '/:id/scorecard', { get: [preventCaching, getScorecard] })
registerApiRoute(matchRoutes, '/:id/overs', { get: [preventCaching, getOverTotals] })
registerApiRoute(matchRoutes, '/:id/history', { get: [preventCaching, getMatchHistory] })
registerApiRoute(matchRoutes, '/:id/history/:cycle/balls', { get: [preventCaching, getCycleDeliveries] })
registerApiRoute(matchRoutes, '/:id/predictions', {
  get: [preventCaching, getPredictionWindow],
  post: [preventCaching, requireUser, postPrediction]
})
registerApiRoute(matchRoutes, '/:id/predictions/mine', { get: [preventCaching, requireUser, getFanPredictions] })
registerApiRoute(matchRoutes, '/:id/leaderboard', { get: [preventCaching, getLeaderboard] })
registerApiRoute(matchRoutes, '/:id/chat', {
  get: [preventCaching, getChat],
  post: [preventCaching, requireUser, chatAttemptLimit, sendChat]
})
registerApiRoute(matchRoutes, '/:id/chat/moderation', {
  get: [preventCaching, requireUser, requireAdmin, getChatModeration],
  post: [preventCaching, requireUser, requireAdmin, postChatModeration]
})
