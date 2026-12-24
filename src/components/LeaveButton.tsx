import { DoorOpen } from 'lucide-react'
import { useState } from 'react'
import type { Multiplayer } from '../hooks/useMultiplayerGame'

/** Asks once more before leaving. Not with window.confirm, which would freeze the host's clock and bots. */
export default function LeaveButton({ game }: { game: Multiplayer }) {
  const [isAsking, setIsAsking] = useState(false)
  const isPlaying = game.state && game.state.phase !== 'LOBBY'
  const [label, consequence] =
    game.status === 'OFFLINE'
      ? ['Thoát ván', 'Thoát rồi thì không chơi tiếp ván này được nữa.']
      : game.isHost
        ? ['Đóng phòng', 'Đóng phòng thì tất cả mọi người đều phải dừng chơi.']
        : ['Rời phòng', isPlaying ? 'Rời bây giờ thì bạn không vào lại ván này được nữa.' : 'Bạn muốn rời phòng này?']
  if (!isAsking) {
    return (
      <button type="button" className="btn" onClick={() => setIsAsking(true)}>
        <DoorOpen aria-hidden size={20} />
        {label}
      </button>
    )
  }
  return (
    <div className="grid gap-3">
      <p>{consequence}</p>
      <div className="flex gap-3">
        <button type="button" className="btn btn-brick" onClick={game.leaveRoom}>
          {label}
        </button>
        <button type="button" className="btn" autoFocus onClick={() => setIsAsking(false)}>
          Ở lại
        </button>
      </div>
    </div>
  )
}
