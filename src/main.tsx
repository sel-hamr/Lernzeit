import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/geist/400.css'
import '@fontsource/geist/500.css'
import '@fontsource/geist/600.css'
import './index.css'
import './lib/install'
import { setUpServiceWorkerUpdates } from './lib/updates'
import { App } from './app/App'
import { removeThorsten } from './data/voice'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

void setUpServiceWorkerUpdates()
// The offline Thorsten voice is gone; delete what it left in this browser.
void removeThorsten().catch(() => undefined)
