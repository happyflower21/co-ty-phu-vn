import { useSyncExternalStore } from 'react'

/** Not among TypeScript's types, because only Chromium has it. An iPhone installs from its share menu. */
interface InstallOffer extends Event {
  prompt(): Promise<unknown>
}

let offer: InstallOffer | null = null
const listeners = new Set<() => void>()

function take(next: InstallOffer | null): void {
  offer = next
  for (const listener of listeners) listener()
}

/** To be called once, early: the browser only says so once, and never inside of the installed app. */
export function awaitInstallOffer(): void {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    take(event as InstallOffer)
  })
  addEventListener('appinstalled', () => take(null))
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Asks whether to install the game as an app, or null where that is not possible (any more). */
export function useInstall(): (() => void) | null {
  const current = useSyncExternalStore(subscribe, () => offer)
  if (!current) return null
  return () => {
    // Good for a single question. After a no, the browser makes another offer when it sees fit.
    take(null)
    void current.prompt()
  }
}
