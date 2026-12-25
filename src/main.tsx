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
import { SESSION_KEY } from './network/multiplayerGame'

startGame()
prepareSound()
awaitInstallOffer()

if (import.meta.env.PROD) {
  // The hash in the name of this file stands for the whole build, see public/sw.js.
  const build = import.meta.url.split('/').pop()
  if ('serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register(`./sw.js?${build}`).catch(() => {}))
  // A game on the home screen of a phone is hardly ever closed, only put aside, and would stay as old as it is.
  document.addEventListener('visibilitychange', async () => {
    const isBusy = () => document.hidden || sessionStorage.getItem(SESSION_KEY) !== null
    if (isBusy()) return
    const page = await fetch('./', { cache: 'no-store' }).then((answer) => answer.text()).catch(() => '')
    const newest = page.match(/assets\/(index-[\w-]+\.js)/)?.[1]
    if (newest && newest !== build && !isBusy()) location.reload()
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
