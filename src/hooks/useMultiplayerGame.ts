import { useEffect, useSyncExternalStore } from 'react'
import { MultiplayerGame } from '../network/multiplayerGame'
import { parseRoomCode } from '../network/protocol'

// One per page and outside React, so that neither re-mounting nor Strict Mode can open a second
// connection, or close the first one while it is still being set up.
const game = new MultiplayerGame(sessionStorage, localStorage)

/** What a crash may cost at most, on every clock. */
const CHECKPOINT_MS = 1_000

/**
 * Has to be called by main.tsx, before the first render: a reloading player never sees the home
 * screen flash by. And as main.tsx cannot be swapped out on its own, Vite then answers every edit of
 * the code behind this hook with a full reload. Hot-swapping that code would start a second game
 * next to the first, whose connection still occupies the room's code.
 */
export function startGame(): void {
  game.resume(parseRoomCode(location.search))
  // The clocks of an offline game stand still for as long as nobody can see them.
  const pause = () => game.setHidden(document.hidden)
  document.addEventListener('visibilitychange', pause)
  pause()
  // Without this, the others would see a closed tab as online for several more seconds.
  addEventListener('pagehide', () => game.suspend())
  setInterval(() => game.checkpoint(), CHECKPOINT_MS)
  addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload()
  })
}

export type Multiplayer = ReturnType<typeof useMultiplayerGame>

export function useMultiplayerGame() {
  const view = useSyncExternalStore(game.subscribe, game.getView)
  const { roomCode } = view

  // The address bar always holds a link that can be shared.
  useEffect(() => {
    const url = new URL(location.href)
    if (roomCode) url.searchParams.set('room', roomCode)
    else url.searchParams.delete('room')
    history.replaceState(null, '', url)
  }, [roomCode])

  return {
    ...view,
    /** Nothing can be sent while the last move is on its way, or without the host. */
    isBlocked: view.isBusy || (!view.isHost && view.status !== 'ONLINE'),
    createRoom: game.createRoom,
    playOffline: game.playOffline,
    joinRoom: game.joinRoom,
    leaveRoom: game.leaveRoom,
    resumeSaved: game.resumeSaved,
    retry: game.retry,
    takeOver: game.takeOver,
    rematch: game.rematch,
    setReady: game.setReady,
    setBotRate: game.setBotRate,
    updateProfile: game.updateProfile,
    setRules: game.setRules,
    addBot: game.addBot,
    removeSeat: game.removeSeat,
    admin: game.admin,
    resetStats: game.resetStats,
    play: game.play,
    finishMove: game.finishMove,
    sendChat: game.sendChat,
    sendEmote: game.sendEmote,
    dismissNotice: game.dismissNotice,
  }
}
