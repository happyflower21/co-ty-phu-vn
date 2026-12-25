import { DoorOpen } from 'lucide-react'
import { useState } from 'react'
import type { Multiplayer } from '../hooks/useMultiplayerGame'

interface Props {
  game: Multiplayer
  /** Just the icon, with the question on a sheet of its own in front of everything. */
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
  const leave = (
    <button type="button" className="btn btn-brick" onClick={game.leaveRoom}>
      {label}
    </button>
  )
  if (isIcon) {
    return (
      <>
        <button type="button" popoverTarget="leave" title={label} aria-label={label} className="btn btn-switch">
          <DoorOpen aria-hidden size={20} />
        </button>
        <div
          id="leave"
          popover="auto"
          className="sheet fixed inset-x-0 top-17 bottom-auto mx-auto w-72 gap-3 px-7 py-6 text-ink open:grid portrait:top-59 portrait:min-[472px]:top-69"
        >
          <p>{consequence}</p>
          <div className="flex gap-3">
            {leave}
            <button type="button" popoverTarget="leave" popoverTargetAction="hide" className="btn">
              Ở lại
            </button>
          </div>
        </div>
      </>
    )
  }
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
        {leave}
        <button type="button" className="btn" autoFocus onClick={() => setIsAsking(false)}>
          Ở lại
        </button>
      </div>
    </div>
  )
}
