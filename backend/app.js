import express from 'express'
import { apiRoutes } from './routes/index.js'
import { errorHandler } from './middlewares/errorHandler.js'

export const app = express()
// Public Render requests arrive through its forwarding proxy.
if (process.env.RENDER === 'true') app.set('trust proxy', 1)
app.disable('x-powered-by')
app.use(express.json())
app.use('/api', apiRoutes)
app.use(errorHandler)
