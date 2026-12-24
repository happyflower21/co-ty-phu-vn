import { Check, Copy, Plus, X } from 'lucide-react'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { BotPersonality, GameState, HouseRules, Player, Token } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { BOT_NAMES } from '../network/hostRoom'
import { MAX_NAME_LENGTH, MAX_PLAYERS, parseRoomCode, TOKENS, type Profile } from '../network/protocol'
import LeaveButton from './LeaveButton'
import PresenceDot from './PresenceDot'
import TokenFigure from './TokenFigure'

const TOKEN_NAMES: Record<Token, string> = {
  ROBOT: 'Robot Nón Lá',
  CUB: 'Xe Cub Đỏ',
  PHO: 'Bát Phở',
  PHIN: 'Phin Cà Phê',
  DRAGON: 'Rồng Con Đồng',
  CYCLO: 'Xích Lô',
}

const RULES: { key: keyof HouseRules; name: string; effect: string }[] = [
  { key: 'speedMode', name: 'Chia sẵn đất', effect: 'Mỗi người nhận ngẫu nhiên 2 ô đất lúc bắt đầu.' },
  {
    key: 'freeParkingJackpot',
    name: 'Quỹ Đỗ Xe',
    effect: 'Tiền thuế, tiền phạt dồn vào ô Đỗ Xe, ai dừng ở đó nhận hết.',
  },
  { key: 'doubleGoBonus', name: 'Thưởng đôi', effect: 'Dừng đúng ô Xuất Phát nhận 600k thay vì 300k.' },
]

const BOTS: { bot: BotPersonality; habit: string }[] = [
  { bot: 'AGGRESSIVE', habit: 'Thấy đất là mua' },
  { bot: 'TRADER', habit: 'Hay gạ đổi đất' },
  { bot: 'CAUTIOUS', habit: 'Giữ tiền, ít liều' },
]

export default function LobbyScreen({ game }: { game: Multiplayer }) {
  if (game.state) return <Room game={game} state={game.state} />
  if (game.status === 'RECONNECTING') return <WayBack game={game} />
  return <Home game={game} />
}

/** The wooden box around every lobby screen: a printed sheet in it, and a tray with the figures. */
function Box({ top, tray, bottom }: Record<'top' | 'tray' | 'bottom', ReactNode>) {
  return (
    <div className="wood-rim p-3 sm:p-4">
      <div className="wood-tray grid gap-4 p-3 sm:p-6 lg:grid-cols-[25rem_1fr] lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:gap-y-0">
        {/* One sheet beside the tray; on small screens two, with the tray between them. */}
        <div aria-hidden className="sheet col-start-1 row-span-2 row-start-1 max-lg:hidden" />
        <div className="px-6 pt-8 pb-7 max-lg:sheet sm:px-8 lg:col-start-1 lg:row-start-1 lg:pb-3">{top}</div>
        <div className="self-center lg:col-start-2 lg:row-span-2 lg:row-start-1">{tray}</div>
        <div className="px-6 pt-7 pb-9 max-lg:sheet sm:px-8 lg:col-start-1 lg:row-start-2 lg:pt-4">{bottom}</div>
      </div>
    </div>
  )
}

function Home({ game }: { game: Multiplayer }) {
  const [profile, setProfile] = useState<Profile>(game.profile)
  // Filled in for whoever follows an invite link, in case they have to try again.
  const [code, setCode] = useState(game.roomCode ?? '')
  const roomCode = parseRoomCode(code)
  const isConnecting = game.status === 'CONNECTING'

  const join = (event: FormEvent) => {
    event.preventDefault()
    if (roomCode) game.joinRoom(roomCode, profile)
  }

  return (
    <Box
      top={
        <>
          <h1 className="text-[2.6rem] leading-[1.18] font-extrabold text-brick sm:text-5xl sm:leading-[1.18]">
            Cờ Tỷ Phú
            <br />
            Việt Nam
          </h1>
          <p className="mt-3 text-[17px]">
            Mua đất từ Lào Cai tới Landmark 81, chơi online cùng bạn bè hoặc với máy.
          </p>
          <label className="mt-6 block">
            <span className="mb-1.5 block font-bold">Tên của bạn</span>
            <input
              className="field"
              value={profile.name}
              placeholder="Khách"
              maxLength={MAX_NAME_LENGTH}
              autoComplete="nickname"
              disabled={isConnecting}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
            />
          </label>
        </>
      }
      tray={
        <TokenPicker
          title="Chọn linh vật"
          value={profile.token}
          isDisabled={isConnecting}
          onPick={(token) => setProfile({ ...profile, token })}
        />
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
          <>
            <button type="button" className="btn btn-brick w-full text-lg" onClick={() => game.createRoom(profile)}>
              Tạo phòng
            </button>
            <button type="button" className="btn mt-4 w-full" onClick={() => game.playOffline(profile)}>
              Chơi Offline với máy
            </button>
            <form onSubmit={join} className="mt-7">
              <label htmlFor="code" className="mb-1.5 block font-bold">
                Có mã phòng rồi?
              </label>
              <div className="flex gap-3">
                <input
                  id="code"
                  className="field font-extrabold tracking-[0.2em] placeholder:font-medium placeholder:tracking-normal"
                  value={code}
                  placeholder="4 chữ cái"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  onChange={({ target: { value } }) =>
                    setCode(parseRoomCode(value) ?? value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))
                  }
                />
                <button type="submit" className="btn flex-none" disabled={!roomCode}>
                  Vào phòng
                </button>
              </div>
            </form>
          </>
        )
      }
    />
  )
}

function WayBack({ game }: { game: Multiplayer }) {
  return (
    <div className="sheet mx-auto mt-[12vh] grid max-w-md gap-5 px-8 py-9">
      <h1 className="text-2xl font-extrabold">Đang vào lại phòng {game.roomCode}…</h1>
      <p>
        {game.isHost
          ? 'Nếu phòng này đang mở ở một tab khác, bạn chơi tiếp ở tab đó nhé.'
          : 'Chỗ của bạn vẫn được giữ. Nếu chủ phòng vừa mất mạng, bạn đợi một chút nhé.'}
      </p>
      {game.trouble && (
        <p>
          <b>Chưa nối được, vẫn đang thử lại.</b>
          <span className="mt-1 block text-[15px] break-words">Mã lỗi {game.trouble}</span>
        </p>
      )}
      <button type="button" className="btn" onClick={game.leaveRoom}>
        Rời phòng
      </button>
    </div>
  )
}

function Room({ game, state }: { game: Multiplayer; state: GameState }) {
  const { isHost, myId, roomCode } = game
  const { players, rules } = state
  const me = players.find((p) => p.id === myId)!
  const host = players.find((p) => p.id === state.hostId)!
  const [tooFew, ready] = roomCode
    ? [
        'Cần ít nhất 2 người: gửi link cho bạn bè rồi quay lại đây chờ, hoặc thêm máy.',
        'Ván chơi chạy trên máy của bạn, nên hãy giữ tab này mở tới hết ván.',
      ]
    : ['Cần ít nhất một máy để chơi cùng.', 'Tải lại trang thì ván vẫn còn, nhưng đóng tab là mất.']

  return (
    <Box
      top={
        <>
          <h1 className="text-2xl leading-snug font-extrabold">
            {!roomCode ? 'Chơi với máy' : isHost ? 'Phòng của bạn' : `Phòng của ${host.name}`}
          </h1>
          {roomCode ? (
            <>
              <p className="plate mt-3 py-4 text-center text-6xl leading-none font-extrabold">
                <span className="sr-only">Mã phòng: </span>
                <span className="mr-[-0.16em] tracking-[0.16em]">{roomCode}</span>
              </p>
              <InviteLink roomCode={roomCode} />
            </>
          ) : (
            <p className="mt-3">Ván này chạy ngay trong trình duyệt của bạn, không cần mạng.</p>
          )}
        </>
      }
      tray={
        <>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4" aria-label="Người chơi">
            {players.map((player) => (
              <Seat key={player.id} game={game} state={state} player={player} />
            ))}
            {Array.from({ length: MAX_PLAYERS - players.length }, (_, i) => (
              <EmptySeat key={i} />
            ))}
          </ul>
          {isHost && players.length < MAX_PLAYERS && <BotButtons onAdd={game.addBot} />}
          <MyProfile game={game} me={me} taken={players.filter((p) => p !== me).map((p) => p.token)} />
        </>
      }
      bottom={
        <>
          <Rules rules={rules} onChange={isHost ? game.setRules : null} />
          {isHost ? (
            <>
              <button
                type="button"
                className="btn btn-brick mt-6 w-full text-lg"
                disabled={players.length < 2 || game.isBusy}
                onClick={() => game.play({ type: 'START_GAME' })}
              >
                Bắt đầu
              </button>
              <p className="mt-4 text-[15px]">{players.length < 2 ? tooFew : ready}</p>
            </>
          ) : (
            <p className="mt-6 text-lg font-bold">Đợi {host.name} bắt đầu ván chơi…</p>
          )}
          <div className="mt-5">
            {roomCode ? (
              <LeaveButton game={game} />
            ) : (
              <button type="button" className="btn" onClick={game.leaveRoom}>
                Quay lại
              </button>
            )}
          </div>
        </>
      }
    />
  )
}

function InviteLink({ roomCode }: { roomCode: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<'COPIED' | 'BLOCKED' | null>(null)
  const link = new URL(`?room=${roomCode}`, location.href).href

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      // The clipboard API is missing on plain http, such as the dev server opened from a phone.
      input.current!.select()
      if (!document.execCommand('copy')) return setResult('BLOCKED')
    }
    setResult('COPIED')
    setTimeout(() => setResult(null), 2000)
  }

  return (
    <div className="mt-4" aria-live="polite">
      <button type="button" className="btn w-full" onClick={copy}>
        {result === 'COPIED' ? <Check aria-hidden size={20} /> : <Copy aria-hidden size={20} />}
        {result === 'COPIED' ? 'Đã copy, gửi cho bạn bè nhé' : 'Copy link mời'}
      </button>
      <label className={result === 'BLOCKED' ? 'mt-3 block' : 'sr-only'} aria-hidden={result !== 'BLOCKED'}>
        Trình duyệt chặn copy, bạn tự copy link này nhé:
        <input ref={input} className="field mt-1.5" readOnly tabIndex={result === 'BLOCKED' ? 0 : -1} value={link} />
      </label>
    </div>
  )
}

function Seat({ game, state, player }: { game: Multiplayer; state: GameState; player: Player }) {
  const { id, name, token, bot } = player
  const isOnline = game.roomCode !== null
  const isAway = game.presence[id] === 'OFFLINE'
  const role = [id === game.myId && 'Bạn', isOnline && id === state.hostId && 'Chủ phòng', bot && 'Máy']
    .filter(Boolean)
    .join(', ')
  return (
    <li className="relative flex flex-col">
      <TokenFigure token={token} className={`mx-auto w-28 sm:w-full sm:max-w-36 ${isAway ? 'opacity-45' : ''}`} />
      <div className="sheet mt-1 grow px-3 py-3.5 text-center">
        <p className="leading-tight font-bold break-words">
          {isOnline && !bot && <PresenceDot isOnline={!isAway} />}
          {name}
        </p>
        <p className="mt-1 text-sm">{isAway ? 'Mất kết nối' : role || 'Đang online'}</p>
      </div>
      {game.isHost && (bot || isAway) && (
        <button
          type="button"
          aria-label={`Bỏ ${name} khỏi phòng`}
          onClick={() => game.removeSeat(id)}
          className="btn absolute top-0 right-0 size-11 min-h-0 p-0"
        >
          <X aria-hidden size={20} />
        </button>
      )}
    </li>
  )
}

function EmptySeat() {
  return (
    <li className="flex flex-col">
      <svg viewBox="0 0 160 190" className="mx-auto w-28 sm:w-full sm:max-w-36" aria-hidden="true">
        <ellipse cx="80" cy="162" rx="52" ry="15" fill="#47290f" opacity="0.75" />
        <path d="M28 162c0 8 23 15 52 15s52-7 52-15" fill="none" stroke="#c1874c" strokeWidth="1.5" opacity="0.8" />
      </svg>
      <p className="mt-1 grid min-h-[4.7rem] grow place-items-center font-bold text-paper">Ghế trống</p>
    </li>
  )
}

function BotButtons({ onAdd }: { onAdd: (bot: BotPersonality) => void }) {
  return (
    <section className="mt-6">
      <h2 className="font-bold text-paper">Thêm máy vào ghế trống</h2>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
        {BOTS.map(({ bot, habit }) => (
          <button key={bot} type="button" className="btn px-2 sm:justify-start sm:px-4 sm:text-left" onClick={() => onAdd(bot)}>
            <Plus aria-hidden size={20} className="flex-none max-sm:hidden" />
            <span>
              {BOT_NAMES[bot]}
              <span className="block text-sm font-medium max-sm:hidden">{habit}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

function MyProfile({ game, me, taken }: { game: Multiplayer; me: Player; taken: Token[] }) {
  // Without the host, a change would be lost.
  const isCutOff = !game.isHost && game.status !== 'ONLINE'
  // Null except while typing: the name that counts is the one the host settled on.
  const [draft, setDraft] = useState<string | null>(null)
  const saveName = () => {
    if (draft?.trim()) game.updateProfile({ name: draft, token: me.token })
    setDraft(null)
  }
  return (
    <section className="mt-7 border-t-2 border-brass pt-5">
      <label className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="font-bold text-paper">Tên của bạn</span>
        <input
          className="field max-w-72"
          value={draft ?? me.name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          disabled={isCutOff}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </label>
      <TokenPicker
        title="Đổi linh vật"
        value={me.token}
        taken={taken}
        // Not me.name: a name typed just before this click may still be on its way to the host.
        onPick={(token) => game.updateProfile({ name: game.profile.name, token })}
        isDisabled={isCutOff}
        isSmall
      />
    </section>
  )
}

interface TokenPickerProps {
  title: string
  value: Token
  taken?: Token[]
  isDisabled?: boolean
  isSmall?: boolean
  onPick: (token: Token) => void
}

function TokenPicker({ title, value, taken = [], isDisabled, isSmall, onPick }: TokenPickerProps) {
  return (
    <fieldset className="min-w-0" disabled={isDisabled}>
      <legend className={`font-bold text-paper ${isSmall ? '' : 'text-xl'}`}>{title}</legend>
      <div className={`mt-2 grid gap-1 ${isSmall ? 'grid-cols-6' : 'grid-cols-3 sm:gap-4'}`}>
        {TOKENS.map((token) => {
          const isTaken = taken.includes(token)
          return (
            <label
              key={token}
              className="flex cursor-pointer flex-col items-center rounded-md pt-1 pb-3 text-center text-paper has-checked:bg-paper has-checked:text-brick has-checked:shadow-card has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-paper has-disabled:cursor-default"
            >
              <input
                type="radio"
                name="token"
                className="sr-only"
                checked={token === value}
                disabled={isTaken}
                onChange={() => onPick(token)}
              />
              <TokenFigure token={token} className={`w-full ${isSmall ? 'max-w-20' : 'max-w-44'} ${isTaken ? 'opacity-35' : ''}`} />
              <span className={`mt-1 text-sm leading-tight font-bold text-balance ${isSmall ? 'max-sm:sr-only' : 'sm:text-base'}`}>
                {isTaken ? 'Đã có chủ' : TOKEN_NAMES[token]}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function Rules({ rules, onChange }: { rules: HouseRules; onChange: ((rules: HouseRules) => void) | null }) {
  return (
    <fieldset disabled={!onChange}>
      <legend className="text-lg font-bold">Luật riêng của ván</legend>
      {RULES.map(({ key, name, effect }) => (
        <label key={key} className={`mt-3 flex items-center justify-between gap-4 ${onChange ? 'cursor-pointer' : ''}`}>
          <span>
            <span className="block font-bold">{name}</span>
            <span className="block text-[15px] leading-snug text-ink-soft">{effect}</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={rules[key]}
            onChange={(e) => onChange?.({ ...rules, [key]: e.target.checked })}
          />
        </label>
      ))}
    </fieldset>
  )
}
