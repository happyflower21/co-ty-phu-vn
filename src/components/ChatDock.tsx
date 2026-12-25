import { Bell, BellOff, MessageCircle, Send, X } from 'lucide-react'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { playSound } from '../audio/soundEngine'
import type { GameState } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { useRemembered } from '../hooks/useRemembered'
import { EMOTES, MAX_CHAT_LENGTH } from '../network/protocol'
import { TOKEN_INK } from '../scene/print'
import TokenFigure from './TokenFigure'

const QUICK_LINES = [
  'Bán đất cho tôi đi!',
  'Xin nhẹ tay!',
  'Sắp phá sản rồi!',
  'Đại gia quá!',
  'Hên thôi nhé!',
  'Đến lượt bạn rồi!',
  'Chơi lại không?',
  'Giao dịch nào!',
]
/** Close enough to the end of the list to go along with it. */
const NEAR_END_PX = 40

const EMOTE_NAMES: Record<(typeof EMOTES)[number], string> = {
  '😂': 'Cười',
  '😭': 'Khóc',
  '😡': 'Tức',
  '🤑': 'Phát tài',
  '👏': 'Vỗ tay',
  '🙏': 'Xin tha',
}

const timeOf = (at: number) => new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

/** A small button at the edge of the table, and a drawer with everything that has been said. `place`: where the button is. */
export default function ChatDock({ game, state, place }: { game: Multiplayer; state: GameState; place: string }) {
  const { chat, myId } = game
  const [isOpen, setIsOpen] = useState(false)
  const [bell, setBell] = useRemembered('chat-bell', ['ON', 'OFF'])
  const [seenId, setSeenId] = useState(0)
  const lastId = chat.at(-1)?.id ?? 0
  if (isOpen && seenId !== lastId) setSeenId(lastId)
  const unread = bell === 'ON' ? chat.filter(({ id, playerId }) => id > seenId && playerId !== myId).length : 0

  const ring = useEffectEvent(() => {
    if (bell === 'ON' && chat.at(-1)?.playerId !== myId) playSound('PAPER')
  })
  useEffect(() => {
    if (lastId > 0) ring()
  }, [lastId])

  return (
    <>
      <button
        type="button"
        title="Trò chuyện"
        aria-label={unread > 0 ? `Trò chuyện, ${unread} tin chưa đọc` : 'Trò chuyện'}
        aria-expanded={isOpen}
        className={`btn btn-switch ${place}`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <MessageCircle aria-hidden size={20} />
        {unread > 0 && (
          <span key={unread} aria-hidden className="absolute -top-1.5 -right-1.5 grid h-5.5 min-w-5.5 place-items-center rounded-full border-2 border-paper bg-brick px-1 text-xs font-extrabold text-paper motion-safe:animate-pop-in">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {isOpen && <Drawer game={game} state={state} isMuted={bell === 'OFF'} onMute={(isMuted) => setBell(isMuted ? 'OFF' : 'ON')} onClose={() => setIsOpen(false)} />}
    </>
  )
}

interface DrawerProps {
  game: Multiplayer
  state: GameState
  isMuted: boolean
  onMute: (isMuted: boolean) => void
  onClose: () => void
}

function Drawer({ game, state, isMuted, onMute, onClose }: DrawerProps) {
  const { chat, myId } = game
  const [draft, setDraft] = useState('')
  const list = useRef<HTMLOListElement>(null)
  const isAtEnd = useRef(true)
  // Whoever has scrolled up to read something is left there.
  useLayoutEffect(() => {
    if (isAtEnd.current) list.current!.scrollTop = list.current!.scrollHeight
  }, [chat])
  const say = (event: FormEvent) => {
    event.preventDefault()
    if (draft.trim() && game.sendChat(draft)) setDraft('')
  }
  return (
    <section
      role="dialog"
      aria-label="Trò chuyện"
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="sheet fixed z-35 flex flex-col gap-2 px-4 pt-3.5 pb-4 motion-safe:animate-slide-in landscape:inset-y-2 landscape:right-[max(0.5rem,env(safe-area-inset-right))] landscape:w-80 landscape:lg:top-auto landscape:lg:h-[min(34rem,calc(100dvh-1rem))] portrait:inset-x-2 portrait:bottom-[max(0.5rem,env(safe-area-inset-bottom))] portrait:mx-auto portrait:h-[min(26rem,58dvh)] portrait:max-w-md"
    >
      <header className="flex items-center gap-1.5">
        <h2 className="flex-1 text-lg font-extrabold">Trò chuyện</h2>
        <button
          type="button"
          title={isMuted ? 'Bật thông báo' : 'Tắt thông báo'}
          aria-label="Tắt thông báo chat"
          aria-pressed={isMuted}
          className="btn btn-switch"
          onClick={() => onMute(!isMuted)}
        >
          {isMuted ? <BellOff aria-hidden size={18} /> : <Bell aria-hidden size={18} />}
        </button>
        <button type="button" title="Thu gọn" aria-label="Thu gọn" className="btn btn-switch" onClick={onClose}>
          <X aria-hidden size={18} />
        </button>
      </header>
      <ol
        ref={list}
        aria-live="polite"
        className="grid min-h-0 flex-1 auto-rows-min gap-2 overflow-y-auto overscroll-contain"
        onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => {
          isAtEnd.current = scrollHeight - scrollTop - clientHeight < NEAR_END_PX
        }}
      >
        {chat.length === 0 && <li className="self-center text-center text-[15px] text-ink-soft">Chưa ai nói gì. Bạn mở lời trước đi!</li>}
        {chat.map(({ id, playerId, name, text, at }) => {
          const player = state.players.find((p) => p.id === playerId)
          return (
            <li key={id} className="flex items-start gap-2">
              <span className="w-8 flex-none">{player && <TokenFigure token={player.token} />}</span>
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2 text-sm leading-tight">
                  <b className="min-w-0 truncate font-extrabold" style={{ color: player && `color-mix(in srgb, ${TOKEN_INK[player.token].primary} 72%, #2f2018)` }}>
                    {playerId === myId ? 'Bạn' : name}
                  </b>
                  <time className="flex-none text-ink-soft">{timeOf(at)}</time>
                </p>
                <p className="text-[15px] leading-snug break-words">{text}</p>
              </div>
            </li>
          )
        })}
      </ol>
      <div className="flex flex-none gap-1.5 overflow-x-auto overscroll-contain pt-0.5 pb-1.5" aria-label="Tin nhắn nhanh">
        {QUICK_LINES.map((line) => (
          <button
            key={line}
            type="button"
            className="min-h-9 flex-none cursor-pointer rounded-full border-[1.5px] border-bronze bg-[#fffdf8] px-3 text-sm font-bold active:bg-print"
            onClick={() => game.sendChat(line)}
          >
            {line}
          </button>
        ))}
      </div>
      <div className="grid flex-none grid-cols-6 gap-1.5" role="group" aria-label="Biểu cảm">
        {EMOTES.map((emote) => (
          <button
            key={emote}
            type="button"
            title={EMOTE_NAMES[emote]}
            aria-label={EMOTE_NAMES[emote]}
            className="btn btn-switch min-w-0 p-0 text-2xl leading-none"
            onClick={() => {
              // Upright, the drawer lies over the card that it comes up beside.
              if (game.sendEmote(emote) && matchMedia('(orientation: portrait)').matches) onClose()
            }}
          >
            {emote}
          </button>
        ))}
      </div>
      <form onSubmit={say} className="mt-1 flex flex-none gap-2">
        <input
          aria-label="Tin nhắn"
          className="field min-h-11 px-3"
          value={draft}
          placeholder="Nhắn cả bàn…"
          maxLength={MAX_CHAT_LENGTH}
          autoComplete="off"
          enterKeyHint="send"
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" aria-label="Gửi" className="btn btn-brick btn-switch flex-none" disabled={!draft.trim()}>
          <Send aria-hidden size={18} />
        </button>
      </form>
    </section>
  )
}
