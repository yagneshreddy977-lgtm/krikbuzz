import { Router } from 'express'
import { getAdminStatus } from '../controllers/adminController.js'
import { requireUser, requireAdmin } from '../middlewares/authMiddleware.js'
import { preventCaching } from '../middlewares/preventCaching.js'
import { registerApiRoute } from './registerApiRoute.js'

export const adminRoutes = Router()

registerApiRoute(adminRoutes, '/status', { get: [requireUser, requireAdmin, preventCaching, getAdminStatus] })
