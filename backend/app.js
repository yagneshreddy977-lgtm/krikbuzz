import express from 'express'
import { apiRoutes } from './routes/index.js'
import { errorHandler } from './middlewares/errorHandler.js'

export const app = express()
app.disable('x-powered-by')
app.use(express.json())
app.use('/api', apiRoutes)
app.use(errorHandler)
