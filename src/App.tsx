import { X } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import Curtain from './components/Curtain'
import type { TilePicker } from './components/GameScreen'
import HostLostPanel from './components/HostLostPanel'
import HomeScreen from './components/HomeScreen'
import LobbyScreen from './components/LobbyScreen'
import { useAdminAccess } from './hooks/useAdminAccess'
import { useTension } from './hooks/useClock'
import { useMultiplayerGame } from './hooks/useMultiplayerGame'
import { useQuality } from './hooks/useQuality'
import { useSound } from './hooks/useSound'

// Whatever is three-dimensional is many times the size of all the rest, so it follows while people gather.
const loadGameScreen = () => import('./components/GameScreen')
const GameScreen = lazy(loadGameScreen)
const WardrobeScreen = lazy(() => import('./components/WardrobeScreen'))
const AdminDashboard = lazy(() => import('./components/AdminDashboard'))

export default function App() {
  const game = useMultiplayerGame()
  const { status, isHost, state, notice } = game
  const isPlaying = state !== null && state.phase !== 'LOBBY'
  const isAtHome = state === null && status !== 'RECONNECTING'
  const [isWardrobeOpen, setIsWardrobeOpen] = useState(false)
  // The music of the match makes way for the fanfare of the winner.
  const track = state?.phase === 'GAME_OVER' ? null : isPlaying ? 'match' : 'lobby'
  const sound = useSound(track, useTension(state, game.matchStartedAt, game.clocksStoppedAt))
  const graphics = useQuality()
  const access = useAdminAccess()
  const [picker, setPicker] = useState<TilePicker | null>(null)
  useEffect(() => void loadGameScreen().catch(() => {}), [])
  // Whatever pops up lies above everything else, the dashboard included.
  useEffect(() => {
    if (access.isOpen) document.querySelector<HTMLElement>(':popover-open')?.hidePopover()
  }, [access.isOpen])
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl grid-cols-1 content-center safe-page">
      <div
        aria-live="polite"
        className={`pointer-events-none fixed inset-x-3 z-10 grid justify-items-center gap-2 ${isPlaying ? 'below-bar' : 'top-[calc(0.75rem+env(safe-area-inset-top,0px))]'}`}
      >
        {status === 'RECONNECTING' && state && isHost && (
          <p className="rounded-md bg-walnut px-5 py-3 font-bold text-paper shadow-card">
            Mạng đang chập chờn nên chưa ai vào phòng được. Đang nối lại…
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
          <Suspense fallback={<Curtain />}>
            <GameScreen game={game} state={state} sound={sound} graphics={graphics} picker={picker} />
          </Suspense>
        </SafetyNet>
      ) : !isAtHome ? (
        <LobbyScreen game={game} sound={sound} graphics={graphics} />
      ) : isWardrobeOpen ? (
        <SafetyNet>
          <Suspense fallback={<p className="text-center text-lg font-bold">Đang mở tủ đồ…</p>}>
            <WardrobeScreen game={game} quality={graphics.quality} onClose={() => setIsWardrobeOpen(false)} />
          </Suspense>
        </SafetyNet>
      ) : (
        <HomeScreen game={game} sound={sound} graphics={graphics} onOpenWardrobe={() => setIsWardrobeOpen(true)} />
      )}
      {game.hostLostAt !== null && state && <HostLostPanel game={game} state={state} lostAt={game.hostLostAt} />}
      {access.isOpen && (
        <SafetyNet>
          <Suspense>
            <AdminDashboard game={game} access={access} sound={sound} graphics={graphics} onPicker={setPicker} />
          </Suspense>
        </SafetyNet>
      )}
    </main>
  )
}

/** For a screen that cannot be downloaded or drawn. Reloading is safe: every tab finds back to its seat. */
class SafetyNet extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false }
  static getDerivedStateFromError() {
    return { hasFailed: true }
  }
  render() {
    if (!this.state.hasFailed) return this.props.children
    return (
      <div className="sheet mx-auto grid max-w-md justify-items-center gap-4 px-8 py-7 text-center">
        <p className="text-lg font-bold">Màn này chưa mở lên được. Bạn kiểm tra mạng rồi tải lại trang, ván đang chơi vẫn còn.</p>
        <button type="button" className="btn btn-brick" onClick={() => location.reload()}>
          Tải lại trang
        </button>
      </div>
    )
  }
}
