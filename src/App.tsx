import { X } from 'lucide-react'
import DebugScreen from './components/DebugScreen'
import LobbyScreen from './components/LobbyScreen'
import { useMultiplayerGame } from './hooks/useMultiplayerGame'

export default function App() {
  const game = useMultiplayerGame()
  const { status, isHost, state, notice } = game
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl grid-cols-1 content-center px-3 py-5 sm:px-6">
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 top-3 z-10 grid justify-items-center gap-2">
        {status === 'RECONNECTING' && state && (
          <p className="rounded-md bg-walnut px-5 py-3 font-bold text-paper shadow-card">
            {isHost
              ? 'Mạng đang chập chờn nên chưa ai vào phòng được. Đang nối lại…'
              : 'Mất liên lạc với chủ phòng. Đang nối lại…'}
            {game.trouble && <span className="mt-1 block text-[15px] font-medium">Mã lỗi {game.trouble}</span>}
          </p>
        )}
        {notice && (
          <div className="pointer-events-auto flex max-w-xl items-center gap-2 rounded-md bg-brick py-2 pr-1 pl-5 font-bold text-paper shadow-card">
            {/* An error code stands on a line of its own. */}
            <p className="min-w-0 break-words whitespace-pre-line">{notice}</p>
            <button
              type="button"
              aria-label="Đóng thông báo"
              onClick={game.dismissNotice}
              className="grid size-11 flex-none cursor-pointer place-items-center rounded-md outline-offset-[-3px] focus-visible:outline-paper"
            >
              <X aria-hidden />
            </button>
          </div>
        )}
      </div>
      {state && state.phase !== 'LOBBY' ? <DebugScreen game={game} state={state} /> : <LobbyScreen game={game} />}
    </main>
  )
}
