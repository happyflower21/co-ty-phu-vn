import { Bot, DoorOpen, Download, Play, Shirt, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useInstall } from '../hooks/useInstall'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { useRemembered } from '../hooks/useRemembered'
import type { Graphics } from '../hooks/useQuality'
import type { SoundSettings } from '../hooks/useSound'
import { MAX_NAME_LENGTH, parseRoomCode } from '../network/protocol'
import { ARENAS } from '../scene/print'
import ArenaFigure from './ArenaFigure'
import Box from './Box'
import DiceFigure from './DiceFigure'
import GuideButton from './GuideButton'
import SettingsMenu from './SettingsMenu'
import TokenFigure from './TokenFigure'

const agoText = (at: number): string => {
  const minutes = Math.floor((Date.now() - at) / 60_000)
  if (minutes < 1) return 'Vừa mới dừng'
  if (minutes < 60) return `Dừng ${minutes} phút trước`
  return minutes < 1440 ? `Dừng ${Math.floor(minutes / 60)} giờ trước` : `Dừng ${Math.floor(minutes / 1440)} ngày trước`
}

/** Where everybody starts: who I am, how I have done so far, and four ways to go on. */
export default function HomeScreen(props: { game: Multiplayer; sound: SoundSettings; graphics: Graphics; onOpenWardrobe: () => void }) {
  const { game, sound, graphics, onOpenWardrobe } = props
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
      isTrayIdle
      top={
        <>
          <div className="flex justify-between">
            <h1 data-admin-door className="text-3xl leading-[1.18] font-extrabold text-brick roomy:text-[2.5rem] roomy:leading-[1.18] lg:text-5xl lg:leading-[1.18]">
              Cờ Tỷ Phú
              <br />
              Việt Nam
            </h1>
            <div className="-mr-1 flex items-start gap-1.5 roomy:mr-0 roomy:grid roomy:content-start">
              <SettingsMenu sound={sound} graphics={graphics} />
            </div>
          </div>
          <p className="mt-3 text-[17px] tight:hidden">Mua đất từ Lào Cai tới Landmark 81, chơi online cùng bạn bè hoặc với máy.</p>
          <label className="mt-4 flex items-center gap-3 roomy:mt-5 roomy:block">
            <span className="flex-none font-bold roomy:mb-1.5 roomy:block">Tên của bạn</span>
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
          {stats.played > 0 && (
            <dl className="mt-3 grid grid-cols-[1fr_1fr_1.3fr] roomy:mt-4">
              {[
                ['Đã chơi', `${stats.played} trận`],
                ['Thắng', `${stats.won} trận`],
                ['Tỉ lệ thắng', `${Math.round((stats.won / stats.played) * 100)}%`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[15px] tight:text-sm">{label}</dt>
                  <dd className="text-lg leading-tight font-extrabold roomy:text-xl">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      }
      tray={
        <div className="relative mx-auto aspect-[16/11] w-2/5 max-w-2xl roomy:my-2 roomy:w-3/5 roomy:wide:w-full wide:max-lg:sticky wide:max-lg:top-8">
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
          <div className="grid gap-3.5 roomy:gap-4">
            {game.saved && (
              <button type="button" className="btn btn-brick" onClick={game.resumeSaved}>
                <Play aria-hidden size={20} className="flex-none" />
                <span>
                  Tiếp tục ván {game.saved.roomCode ? `ở phòng ${game.saved.roomCode}` : 'với máy'}
                  <span className="block text-sm font-medium">{agoText(game.saved.savedAt)}</span>
                </span>
              </button>
            )}
            <button type="button" className={`btn text-lg ${game.saved ? '' : 'btn-brick'}`} onClick={() => game.createRoom(profile)}>
              <Users aria-hidden size={22} />
              Tạo phòng mới
            </button>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className="btn px-2" aria-expanded={isJoining} onClick={() => setIsJoining(!isJoining)}>
                <DoorOpen aria-hidden size={20} className="flex-none tight:hidden" />
                Vào phòng
              </button>
              <button type="button" className="btn px-2" onClick={() => game.playOffline(profile)}>
                <Bot aria-hidden size={20} className="flex-none tight:hidden" />
                Chơi với máy
              </button>
            </div>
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
                  Vào
                </button>
              </form>
            )}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className="btn px-2" onClick={onOpenWardrobe}>
                <Shirt aria-hidden size={20} className="flex-none tight:hidden" />
                Tủ đồ
              </button>
              <GuideButton />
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
