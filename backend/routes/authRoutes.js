import { Router } from 'express'
import { signup, login, getBrowserSession, clearBrowserSession, getCurrentUser, getMyActivity, getMyPredictionAwards } from '../controllers/authController.js'
import { requireUser } from '../middlewares/authMiddleware.js'
import { authRateLimit } from '../middlewares/authRateLimit.js'
import { preventCaching } from '../middlewares/preventCaching.js'
import { validateSignup, validateLogin } from '../validators/authValidator.js'
import { registerApiRoute } from './registerApiRoute.js'

export const authRoutes = Router()

authRoutes.use(preventCaching)
registerApiRoute(authRoutes, '/signup', { post: [authRateLimit, validateSignup, signup] })
registerApiRoute(authRoutes, '/login', { post: [authRateLimit, validateLogin, login] })
registerApiRoute(authRoutes, '/session', { get: [getBrowserSession], delete: [clearBrowserSession] })
registerApiRoute(authRoutes, '/me', { get: [requireUser, getCurrentUser] })
registerApiRoute(authRoutes, '/me/activity', { get: [requireUser, getMyActivity] })
registerApiRoute(authRoutes, '/me/prediction-awards', { get: [requireUser, getMyPredictionAwards] })
