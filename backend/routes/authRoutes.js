import { Router } from 'express'
import { signup, login, getCurrentUser, getMyActivity } from '../controllers/authController.js'
import { requireUser } from '../middlewares/authMiddleware.js'
import { authRateLimit } from '../middlewares/authRateLimit.js'
import { preventCaching } from '../middlewares/preventCaching.js'
import { validateSignup, validateLogin } from '../validators/authValidator.js'

export const authRoutes = Router()

authRoutes.use(preventCaching)
authRoutes.post('/signup', authRateLimit, validateSignup, signup)
authRoutes.post('/login', authRateLimit, validateLogin, login)
authRoutes.get('/me', requireUser, getCurrentUser)
authRoutes.get('/me/activity', requireUser, getMyActivity)
