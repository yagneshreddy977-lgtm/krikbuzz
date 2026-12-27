import React from 'react'
import { createRoot } from 'react-dom/client'
import { MatchCentrePage } from './pages/MatchCentrePage.jsx'
import './styles/global.css'
import './styles/matchPreview.css'

createRoot(document.getElementById('root')).render(<MatchCentrePage />)
