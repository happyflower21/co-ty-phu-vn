import { Unplug } from 'lucide-react'
import type { GameState } from '../engine/types'
import { useSecondsLeft } from '../hooks/useClock'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { HOST_WAIT_MS } from '../network/pace'

/** For a guest who has lost the host: how long to wait, and what can be done after that. */
export default function HostLostPanel({ game, state, lostAt }: { game: Multiplayer; state: GameState; lostAt: number }) {
  const seconds = useSecondsLeft(lostAt + HOST_WAIT_MS)!
  const host = state.players.find((p) => p.id === state.hostId)!.name
  const isMatch = state.phase !== 'LOBBY'
  const isWaiting = seconds > 0 && !game.isTakingOver
  return (
    <section
      role="alertdialog"
      aria-labelledby="host-lost"
      className="sheet fixed top-1/2 left-1/2 z-40 grid max-h-[calc(100dvh-1rem)] w-[min(27rem,calc(100vw-1rem))] -translate-1/2 gap-3 overflow-y-auto px-7 py-6 motion-safe:animate-lay-down"
    >
      <div className="flex items-center gap-3">
        <Unplug aria-hidden size={28} className="flex-none text-brick" />
        <h2 id="host-lost" className="flex-1 text-xl leading-tight font-extrabold">
          Mất kết nối với chủ phòng
        </h2>
        {isWaiting && (
          <span role="timer" className="rounded-full border-2 border-brick px-3 py-0.5 text-lg font-extrabold text-brick tabular-nums">
            {seconds}s
          </span>
        )}
      </div>
      <p aria-live="polite">
        {game.isTakingOver
          ? 'Đang khôi phục ván trên máy bạn, đợi mọi người vào lại…'
          : isWaiting
            ? `Đang kết nối lại với ${host}…`
            : `${host} vẫn chưa quay lại. Máy bạn vẫn đang gọi tiếp.`}
        {isMatch && ' Đồng hồ đang dừng, tiền và đất của mọi người giữ nguyên.'}
      </p>
      {!navigator.onLine && <p className="font-bold text-brick">Máy bạn đang không có mạng. Bạn kiểm tra Wi-Fi hoặc 4G trước nhé.</p>}
      {!isWaiting && (
        <>
          <div className="flex flex-wrap gap-3 pt-1">
            {isMatch && !game.isTakingOver && (
              <button type="button" className="btn btn-brick flex-auto" onClick={game.takeOver}>
                Khôi phục ván
              </button>
            )}
            <button type="button" className="btn flex-auto" onClick={game.retry}>
              Thử lại
            </button>
            <button type="button" className="btn flex-auto" onClick={game.leaveRoom}>
              Về sảnh
            </button>
          </div>
          {isMatch && (
            <p className="text-[15px] leading-snug text-ink-soft">
              Khôi phục ván: bạn làm chủ phòng thay {host}, ván chạy tiếp từ đúng chỗ đang dừng.
            </p>
          )}
        </>
      )}
      {game.trouble && <p className="text-sm text-ink-soft">Mã lỗi {game.trouble}</p>}
    </section>
  )
}
