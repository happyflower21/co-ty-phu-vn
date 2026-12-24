import { X } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import LobbyScreen from './components/LobbyScreen'
import { useMultiplayerGame } from './hooks/useMultiplayerGame'

// The three-dimensional board is many times the size of the lobby, so it follows while people gather.
const loadGameScreen = () => import('./components/GameScreen')
const GameScreen = lazy(loadGameScreen)

export default function App() {
  const game = useMultiplayerGame()
  const { status, isHost, state, notice } = game
  const isPlaying = state !== null && state.phase !== 'LOBBY'
  useEffect(() => void loadGameScreen().catch(() => {}), [])
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl grid-cols-1 content-center px-3 py-5 sm:px-6">
      <div
        aria-live="polite"
        className={`pointer-events-none fixed inset-x-3 z-10 grid justify-items-center gap-2 ${isPlaying ? 'top-24 portrait:top-44' : 'top-3'}`}
      >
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
      {isPlaying ? (
        <SafetyNet>
          <Suspense fallback={<p className="text-center text-lg font-bold">Đang lấy bàn cờ ra…</p>}>
            <GameScreen game={game} state={state} />
          </Suspense>
        </SafetyNet>
      ) : (
        <LobbyScreen game={game} />
      )}
    </main>
  )
}

/** For a board that cannot be downloaded or drawn. Reloading is safe: every tab finds back to its seat. */
class SafetyNet extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false }
  static getDerivedStateFromError() {
    return { hasFailed: true }
  }
  render() {
    if (!this.state.hasFailed) return this.props.children
    return (
      <div className="sheet mx-auto grid max-w-md justify-items-center gap-4 px-8 py-7 text-center">
        <p className="text-lg font-bold">Bàn cờ chưa mở lên được. Bạn kiểm tra mạng rồi tải lại trang, ván đang chơi vẫn còn.</p>
        <button type="button" className="btn btn-brick" onClick={() => location.reload()}>
          Tải lại trang
        </button>
      </div>
    )
  }
}
