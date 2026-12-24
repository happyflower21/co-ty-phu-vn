import { DoorOpen } from 'lucide-react'
import { useState } from 'react'
import type { Multiplayer } from '../hooks/useMultiplayerGame'

interface Props {
  game: Multiplayer
  /** Just the icon, with the question on a sheet of its own below it. */
  isIcon?: boolean
}

/** Asks once more before leaving. Not with window.confirm, which would freeze the host's clock and bots. */
export default function LeaveButton({ game, isIcon = false }: Props) {
  const [isAsking, setIsAsking] = useState(false)
  const isPlaying = game.state && game.state.phase !== 'LOBBY'
  const [label, consequence] =
    game.status === 'OFFLINE'
      ? ['Thoát ván', 'Thoát rồi thì không chơi tiếp ván này được nữa.']
      : game.isHost
        ? ['Đóng phòng', 'Đóng phòng thì tất cả mọi người đều phải dừng chơi.']
        : ['Rời phòng', isPlaying ? 'Rời bây giờ thì bạn không vào lại ván này được nữa.' : 'Bạn muốn rời phòng này?']
  const question = isAsking && (
    <div className={isIcon ? 'sheet absolute top-full right-0 z-10 mt-3 grid w-72 gap-3 px-7 py-6' : 'grid gap-3'}>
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
  if (question && !isIcon) return question
  return (
    <div className="relative">
      <button
        type="button"
        title={isIcon ? label : undefined}
        aria-label={isIcon ? label : undefined}
        aria-expanded={isIcon ? isAsking : undefined}
        className={`btn ${isIcon ? 'btn-switch' : ''}`}
        onClick={() => setIsAsking(!isAsking)}
      >
        <DoorOpen aria-hidden size={20} />
        {!isIcon && label}
      </button>
      {question}
    </div>
  )
}
