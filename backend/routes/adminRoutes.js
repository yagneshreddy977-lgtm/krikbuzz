import { Router } from 'express'
import { getAdminStatus } from '../controllers/adminController.js'
import { requireUser, requireAdmin } from '../middlewares/authMiddleware.js'
import { preventCaching } from '../middlewares/preventCaching.js'

export const adminRoutes = Router()

adminRoutes.get('/status', requireUser, requireAdmin, preventCaching, getAdminStatus)
