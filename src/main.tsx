import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/be-vietnam-pro/800.css'
import '@fontsource/be-vietnam-pro/900.css'
import './index.css'
import App from './App.tsx'
import { prepareSound } from './audio/soundEngine'
import { awaitInstallOffer } from './hooks/useInstall'
import { startGame } from './hooks/useMultiplayerGame'

startGame()
prepareSound()
awaitInstallOffer()

// The hash in the name of this file stands for the whole build, see public/sw.js.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register(`./sw.js?${import.meta.url.split('/').pop()}`).catch(() => {})
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
