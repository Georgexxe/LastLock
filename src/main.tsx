import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/league-gothic/wdth.css'
import '@fontsource-variable/libre-franklin/wght.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/screens.css'
import './styles/board.css'
import './styles/notes.css'
import './styles/editor.css'
import './styles/scout.css'
import './styles/studio.css'
import './styles/room.css'
import './styles/print.css'
import { App } from './ui/App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
