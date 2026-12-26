import { Check, ChevronDown, Copy, Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import type { BotPersonality, GameState, HouseRules, Player, Token } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import type { Graphics } from '../hooks/useQuality'
import type { SoundSettings } from '../hooks/useSound'
import { BOT_NAMES } from '../network/hostRoom'
import { MAX_NAME_LENGTH, MAX_PLAYERS, TOKENS } from '../network/protocol'
import { money, TOKEN_NAMES } from '../scene/print'
import { BOT_HABITS } from './tableTalk'
import Box from './Box'
import ChatDock from './ChatDock'
import LeaveButton from './LeaveButton'
import PingBars from './PingBars'
import PresenceDot from './PresenceDot'
import QrButton from './QrButton'
import SettingsMenu from './SettingsMenu'
import TokenFigure from './TokenFigure'

const RULES: { key: 'speedMode' | 'freeParkingJackpot' | 'doubleGoBonus'; name: string; effect: string }[] = [
  { key: 'speedMode', name: 'Chia sẵn đất', effect: 'Mỗi người nhận ngẫu nhiên 2 ô đất lúc bắt đầu.' },
  {
    key: 'freeParkingJackpot',
    name: 'Quỹ Đỗ Xe',
    effect: 'Tiền thuế, tiền phạt dồn vào ô Đỗ Xe, ai dừng ở đó nhận hết.',
  },
  { key: 'doubleGoBonus', name: 'Thưởng đôi', effect: 'Dừng đúng ô Xuất Phát nhận 600k thay vì 300k.' },
]

const STARTING_CASH: HouseRules['startingCash'][] = [2000, 3000, 5000]
/** Without a limit, the game goes on until only one player is left. */
const MATCH_DURATIONS: HouseRules['matchDurationSec'][] = [900, 1200, 1800, null]

/** Whether there is room to have everything unfolded from the start. */
const isRoomy = (): boolean => matchMedia('(width >= 64rem) and (height >= 52rem)').matches

/** The room before the game: who is there, and by which rules they are going to play. */
export default function LobbyScreen({ game, sound, graphics }: { game: Multiplayer; sound: SoundSettings; graphics: Graphics }) {
  return game.state ? <Room game={game} state={game.state} sound={sound} graphics={graphics} /> : <WayBack game={game} />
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

function Room({ game, state, sound, graphics }: { game: Multiplayer; state: GameState; sound: SoundSettings; graphics: Graphics }) {
  const { isHost, myId, roomCode } = game
  const { players, rules } = state
  const me = players.find((p) => p.id === myId)!
  const host = players.find((p) => p.id === state.hostId)!
  const [tooFew, hint] = roomCode
    ? [
        'Cần ít nhất 2 người: gửi link cho bạn bè rồi quay lại đây chờ, hoặc thêm máy.',
        'Ván chơi chạy trên máy của bạn, nên hãy giữ tab này mở. Bạn mà mất mạng lâu thì một người khác thay bạn giữ ván.',
      ]
    : ['Cần ít nhất một máy để chơi cùng.', 'Lỡ đóng tab giữa chừng thì về trang chủ bấm Tiếp tục ván.']
  const guests = players.filter((p) => !p.bot && p.id !== state.hostId)
  const readyCount = guests.filter((p) => game.ready.includes(p.id)).length
  const isReady = game.ready.includes(myId!)

  return (
    // Room to scroll everything out from under the bar with the button.
    <div className="max-lg:pb-24">
    <Box
      top={
        <>
          <div className="flex items-start justify-between gap-1.5">
            <h1 className="min-w-0 flex-1 text-xl leading-snug font-extrabold break-words sm:text-2xl">
              {!roomCode ? 'Chơi với máy' : isHost ? 'Phòng của bạn' : `Phòng của ${host.name}`}
            </h1>
            <SettingsMenu sound={sound} graphics={graphics} />
          </div>
          {roomCode ? (
            <>
              <p className="plate mt-2 py-3.5 text-center text-[2.75rem] leading-none font-extrabold sm:mt-3 sm:py-4 sm:text-6xl">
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
          <ul className="grid grid-cols-2 gap-2 roomy:gap-x-3 roomy:gap-y-5 roomy:md:portrait:grid-cols-4 roomy:lg:grid-cols-4" aria-label="Người chơi">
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
          {isHost && <p className="mt-4 text-[15px] leading-snug">{players.length < 2 ? tooFew : hint}</p>}
          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t-3 border-brass bg-mahogany px-[max(1rem,env(safe-area-inset-left))] pt-2.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] text-paper lg:sticky lg:inset-x-auto lg:mt-3 lg:border-0 lg:bg-paper lg:px-0 lg:py-3 lg:text-ink">
            {isHost ? (
              <>
                <button
                  type="button"
                  className="btn btn-brick mx-auto max-w-xl flex-1 text-lg"
                  disabled={players.length < 2 || game.isBusy}
                  onClick={() => game.play({ type: 'START_GAME' })}
                >
                  Bắt đầu
                </button>
                {guests.length > 0 && (
                  <p aria-live="polite" className="flex-none text-[15px] font-bold">
                    {readyCount}/{guests.length} sẵn sàng
                  </p>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={isReady}
                  disabled={game.status !== 'ONLINE'}
                  className={`btn flex-1 text-lg ${isReady ? 'text-ink' : 'btn-brick'}`}
                  onClick={() => game.setReady(!isReady)}
                >
                  {isReady && <Check aria-hidden size={20} className="text-leaf" />}
                  {isReady ? 'Đã sẵn sàng' : 'Sẵn sàng'}
                </button>
                <p className="min-w-0 flex-1 text-[15px] leading-tight font-bold">Đợi {host.name} bắt đầu…</p>
              </>
            )}
          </div>
          <div className="mt-5">
            {roomCode ? (
              <LeaveButton game={game} />
            ) : (
              <button type="button" className="btn" onClick={game.leaveRoom}>
                Quay lại
              </button>
            )}
          </div>
          {roomCode && (
            <ChatDock
              game={game}
              state={state}
              place="fixed right-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-20 lg:right-5 lg:bottom-5"
            />
          )}
        </>
      }
    />
    </div>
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
    <div className="mt-3 sm:mt-4" aria-live="polite">
      <div className="flex gap-2.5">
        <button type="button" className="btn min-w-0 flex-1 px-2" onClick={copy}>
          {result === 'COPIED' ? <Check aria-hidden size={20} className="flex-none" /> : <Copy aria-hidden size={20} className="flex-none" />}
          {result === 'COPIED' ? 'Đã copy' : 'Copy link mời'}
        </button>
        <QrButton link={link} roomCode={roomCode} />
      </div>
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
  const isReady = game.ready.includes(id)
  const emote = game.emotes.find((bubble) => bubble.playerId === id)
  const role = [id === game.myId && 'Bạn', isOnline && id === state.hostId && 'Chủ phòng', bot && 'Máy']
    .filter(Boolean)
    .join(', ')
  return (
    // On a phone, a row of two small cards instead of figures on a table.
    <li className="relative flex tight:sheet tight:items-center tight:outline-none tight:gap-1 tight:py-1.5 tight:pr-2 tight:pl-1.5 roomy:flex-col">
      <TokenFigure token={token} className={`w-10 flex-none roomy:mx-auto roomy:w-full roomy:max-w-36 ${isAway ? 'opacity-45' : ''}`} />
      <div className="min-w-0 grow roomy:sheet roomy:mt-1 roomy:px-3 roomy:py-3.5 roomy:text-center">
        <p className={`leading-tight font-bold break-words tight:text-[15px] ${game.isHost && (bot || isAway) ? 'tight:pr-9' : ''}`}>
          {isOnline && !bot && <PresenceDot isOnline={!isAway} />}
          {name}
        </p>
        <p className="text-sm leading-tight roomy:mt-1">
          {isAway ? 'Đang kết nối lại' : isReady ? <b className="text-leaf">Sẵn sàng</b> : role || 'Online'}
          {id === game.myId && game.pingMs !== null && <PingBars ms={game.pingMs} className="ml-1 inline-block size-4.5 align-text-bottom" />}
        </p>
      </div>
      {emote && (
        <span key={emote.id} className="slip pointer-events-none absolute -top-3 -left-2 z-10 grid size-13 animate-emote place-items-center rounded-full text-3xl motion-reduce:animate-show-by roomy:left-1/2 roomy:-translate-x-1/2">
          {emote.emote}
        </span>
      )}
      {game.isHost && (bot || isAway) && (
        <button
          type="button"
          aria-label={`Bỏ ${name} khỏi phòng`}
          onClick={() => game.removeSeat(id)}
          className="btn absolute top-1/2 right-2.5 size-8 min-h-0 -translate-y-1/2 p-0 after:absolute after:-inset-1.5 roomy:top-0 roomy:right-0 roomy:size-11 roomy:translate-y-0"
        >
          <X aria-hidden size={20} />
        </button>
      )}
    </li>
  )
}

function EmptySeat() {
  return (
    <li className="flex tight:min-h-15 tight:rounded-md tight:border-2 tight:border-dashed tight:border-paper/50 roomy:flex-col">
      <svg viewBox="0 0 160 190" className="mx-auto w-full max-w-36 tight:hidden" aria-hidden="true">
        <ellipse cx="80" cy="162" rx="52" ry="15" fill="#47290f" opacity="0.75" />
        <path d="M28 162c0 8 23 15 52 15s52-7 52-15" fill="none" stroke="#c1874c" strokeWidth="1.5" opacity="0.8" />
      </svg>
      <p className="grid grow place-items-center font-bold text-paper roomy:mt-1 roomy:min-h-[4.7rem]">Ghế trống</p>
    </li>
  )
}

function BotButtons({ onAdd }: { onAdd: (bot: BotPersonality) => void }) {
  return (
    <section className="mt-3 roomy:mt-6">
      <h2 className="font-bold text-paper tight:sr-only">Thêm máy vào ghế trống</h2>
      <div className="grid roomy:mt-2 grid-cols-3 gap-2 roomy:gap-3">
        {(['AGGRESSIVE', 'TRADER', 'CAUTIOUS'] as const).map((bot) => (
          <button key={bot} type="button" className="btn px-1.5 tight:gap-1.5 tight:text-[15px] tight:whitespace-nowrap roomy:justify-start roomy:px-4 roomy:text-left" onClick={() => onAdd(bot)}>
            <Plus aria-hidden size={20} className="flex-none tight:-mr-1 tight:size-4" />
            <span>
              {BOT_NAMES[bot]}
              <span className="block text-sm font-medium tight:hidden">{BOT_HABITS[bot].habit}</span>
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
    if (draft?.trim()) game.updateProfile({ ...game.profile, name: draft, token: me.token })
    setDraft(null)
  }
  return (
    <details className="group mt-3 border-t-2 border-brass sm:mt-7" open={isRoomy()}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 font-bold text-paper focus-visible:outline-paper sm:mt-2">
        Đổi tên, linh vật
        <ChevronDown aria-hidden size={18} className="transition-[rotate] group-open:rotate-180" />
      </summary>
      <label className="mt-1 mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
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
        onPick={(token) => game.updateProfile({ ...game.profile, token })}
        isDisabled={isCutOff}
      />
    </details>
  )
}

interface TokenPickerProps {
  title: string
  value: Token
  taken: Token[]
  isDisabled?: boolean
  onPick: (token: Token) => void
}

function TokenPicker({ title, value, taken, isDisabled, onPick }: TokenPickerProps) {
  return (
    <fieldset className="min-w-0" disabled={isDisabled}>
      <legend className="font-bold text-paper">{title}</legend>
      <div className="mt-2 grid grid-cols-6 gap-1">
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
              <TokenFigure token={token} className={`w-full max-w-20 ${isTaken ? 'opacity-35' : ''}`} />
              <span className="mt-1 text-sm leading-tight font-bold text-balance max-sm:sr-only">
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
      <p className="mt-1 text-[15px] leading-snug">
        {rules.survivalMode
          ? 'Không giới hạn giờ, gom đủ 3 nhóm màu vẫn chơi tiếp. Ai trụ lại cuối cùng thì thắng, phá sản càng muộn hạng càng cao.'
          : 'Gom trọn 3 nhóm màu hoặc còn lại một mình là thắng ngay. Hết giờ thì ai nhiều tài sản nhất thắng.'}
      </p>
      <Choice
        title="Tiền khởi điểm"
        options={STARTING_CASH.map((amount) => [amount, money(amount)])}
        value={rules.startingCash}
        onPick={(startingCash) => onChange?.({ ...rules, startingCash })}
      />
      <Choice
        title="Thời gian trận"
        options={MATCH_DURATIONS.map((sec) => [sec, sec === null ? 'Phá sản tới cùng (∞)' : `${sec / 60} phút`])}
        value={rules.matchDurationSec}
        onPick={(matchDurationSec) => onChange?.({ ...rules, matchDurationSec, survivalMode: matchDurationSec === null })}
      />
      <details className="group mt-2" open={isRoomy()}>
        <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 font-bold">
          Luật nâng cao{RULES.some(({ key }) => rules[key]) && `: ${RULES.filter(({ key }) => rules[key]).map(({ name }) => name).join(', ')}`}
          <ChevronDown aria-hidden size={18} className="flex-none transition-[rotate] group-open:rotate-180" />
        </summary>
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
      </details>
    </fieldset>
  )
}

interface ChoiceProps<T extends number | null> {
  title: string
  options: [value: T, label: string][]
  value: T
  onPick: (value: T) => void
}

function Choice<T extends number | null>({ title, options, value, onPick }: ChoiceProps<T>) {
  return (
    <div role="radiogroup" aria-label={title} className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <span className="font-bold">{title}</span>
      <span className="flex flex-wrap gap-1.5">
        {options.map(([option, label]) => (
          <label
            key={label}
            className="btn min-h-11 px-3 whitespace-nowrap has-checked:btn-brick has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-disabled:cursor-default"
          >
            <input type="radio" name={title} className="sr-only" checked={option === value} onChange={() => onPick(option)} />
            {label}
          </label>
        ))}
      </span>
    </div>
  )
}
