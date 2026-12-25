import { Bot, DoorOpen, Download, Shirt, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useInstall } from '../hooks/useInstall'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { useRemembered } from '../hooks/useRemembered'
import type { SoundSettings } from '../hooks/useSound'
import { MAX_NAME_LENGTH, parseRoomCode } from '../network/protocol'
import { ARENAS } from '../scene/print'
import ArenaFigure from './ArenaFigure'
import Box from './Box'
import DiceFigure from './DiceFigure'
import SettingsMenu from './SettingsMenu'
import TokenFigure from './TokenFigure'

/** Where everybody starts: who I am, how I have done so far, and four ways to go on. */
export default function HomeScreen({ game, sound, onOpenWardrobe }: { game: Multiplayer; sound: SoundSettings; onOpenWardrobe: () => void }) {
  const { stats } = game
  const [name, setName] = useState(game.profile.name)
  const profile = { ...game.profile, name }
  const [arena] = useRemembered('arena', ARENAS)
  // Filled in for whoever follows an invite link, in case they have to try again.
  const [code, setCode] = useState(game.roomCode ?? '')
  const [isJoining, setIsJoining] = useState(game.roomCode !== null)
  const roomCode = parseRoomCode(code)
  const isConnecting = game.status === 'CONNECTING'
  const install = useInstall()

  const join = (event: FormEvent) => {
    event.preventDefault()
    if (roomCode) game.joinRoom(roomCode, profile)
  }

  return (
    <Box
      top={
        <>
          <div className="flex justify-between">
            <h1 data-admin-door className="text-[2.5rem] leading-[1.18] font-extrabold text-brick lg:text-5xl lg:leading-[1.18]">
              Cờ Tỷ Phú
              <br />
              Việt Nam
            </h1>
            <div className="-mr-3 grid content-start gap-1.5 sm:mr-0">
              <SettingsMenu sound={sound} />
            </div>
          </div>
          <p className="mt-3 text-[17px]">Mua đất từ Lào Cai tới Landmark 81, chơi online cùng bạn bè hoặc với máy.</p>
          <label className="mt-5 block">
            <span className="mb-1.5 block font-bold">Tên của bạn</span>
            <input
              className="field"
              value={name}
              placeholder="Khách"
              maxLength={MAX_NAME_LENGTH}
              autoComplete="nickname"
              disabled={isConnecting}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => !isConnecting && game.updateProfile(profile)}
            />
          </label>
          <dl className="mt-4 grid grid-cols-[1fr_1fr_1.3fr]">
            {[
              ['Đã chơi', `${stats.played} trận`],
              ['Thắng', `${stats.won} trận`],
              ['Tỉ lệ thắng', stats.played ? `${Math.round((stats.won / stats.played) * 100)}%` : 'Chưa có'],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[15px]">{label}</dt>
                <dd className="text-xl leading-tight font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
        </>
      }
      tray={
        <div className="relative mx-auto aspect-[16/11] w-3/5 max-w-2xl sm:my-2 sm:w-full wide:max-lg:sticky wide:max-lg:top-8">
          <ArenaFigure arena={arena} hasBoard className="absolute bottom-0 w-full" />
          <TokenFigure token={profile.token} className="absolute bottom-[17%] left-[31%] w-[38%]" />
          <DiceFigure dice={profile.dice} value={5} className="absolute right-[19%] bottom-[16%] w-[8.5%] rotate-[14deg]" />
          <DiceFigure dice={profile.dice} value={1} className="absolute right-[10.5%] bottom-[25%] w-[8.5%] -rotate-8" />
        </div>
      }
      bottom={
        isConnecting ? (
          <div className="grid gap-4">
            <p aria-live="polite" className="text-lg font-bold">
              {game.roomCode ? `Đang vào phòng ${game.roomCode}…` : 'Đang mở phòng…'}
            </p>
            <p>Nếu đợi lâu, bạn {game.roomCode ? 'xem lại mã phòng đã đúng chưa' : 'kiểm tra lại mạng'} nhé.</p>
            <button type="button" className="btn" onClick={game.leaveRoom}>
              Thôi, quay lại
            </button>
          </div>
        ) : (
          <div className="grid gap-4">
            <button type="button" className="btn btn-brick text-lg" onClick={() => game.createRoom(profile)}>
              <Users aria-hidden size={22} />
              Tạo phòng mới
            </button>
            <button type="button" className="btn" aria-expanded={isJoining} onClick={() => setIsJoining(!isJoining)}>
              <DoorOpen aria-hidden size={20} />
              Vào phòng bằng mã
            </button>
            {isJoining && (
              <form onSubmit={join} className="flex gap-3">
                <input
                  aria-label="Mã phòng"
                  className="field font-extrabold tracking-[0.2em] placeholder:font-medium placeholder:tracking-normal"
                  value={code}
                  placeholder="4 chữ cái"
                  autoFocus
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  onChange={({ target: { value } }) =>
                    setCode(parseRoomCode(value) ?? value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))
                  }
                />
                <button type="submit" className="btn btn-brick flex-none" disabled={!roomCode}>
                  Vào phòng
                </button>
              </form>
            )}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className="btn px-2" onClick={() => game.playOffline(profile)}>
                <Bot aria-hidden size={20} className="flex-none max-sm:hidden" />
                Chơi với máy
              </button>
              <button type="button" className="btn px-2" onClick={onOpenWardrobe}>
                <Shirt aria-hidden size={20} className="flex-none max-sm:hidden" />
                Tủ đồ
              </button>
            </div>
            {install && (
              <button type="button" className="btn btn-switch justify-self-center px-4 text-[15px]" onClick={install}>
                <Download aria-hidden size={18} />
                Cài App
              </button>
            )}
          </div>
        )
      }
    />
  )
}
