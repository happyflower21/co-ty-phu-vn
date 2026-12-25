import {
  Building2,
  CircleParking,
  Coins,
  Crown,
  Dices,
  Flag,
  Gavel,
  Handshake,
  HandCoins,
  House,
  Landmark,
  Lock,
  LockOpen,
  PartyPopper,
  RefreshCw,
  Stamp,
  Timer,
  TrendingDown,
  WalletCards,
  Wrench,
  ZapOff,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { GameEvent, GameState } from '../engine/types'
import { useMatchSeconds, useTicker } from '../hooks/useClock'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import type { NewsItem } from '../network/multiplayerGame'
import { clockText, ENDING_SEC } from '../network/pace'
import { TOKEN_INK } from '../scene/print'
import { headlineOf, spotlightOf, whoseNews } from './newsTalk'

const ICONS: Record<GameEvent['kind'], LucideIcon> = {
  START: Flag,
  ROLL: Dices,
  GO: Flag,
  JACKPOT: CircleParking,
  CARD: WalletCards,
  TAX: Stamp,
  RENT: Coins,
  BUY: House,
  BUILD: Building2,
  SELL: HandCoins,
  BUYOUT: RefreshCw,
  MORTGAGE: Landmark,
  UNMORTGAGE: Landmark,
  UNSOLD: Gavel,
  FESTIVAL: PartyPopper,
  BLACKOUT: ZapOff,
  TRADE: Handshake,
  MONOPOLY: Crown,
  JAIL: Lock,
  FREED: LockOpen,
  BANKRUPT: TrendingDown,
  ADMIN: Wrench,
}

interface Props {
  game: Multiplayer
  state: GameState
  due: NewsItem[]
  /** Buttons to the right of the news, or below them on an upright phone. */
  children: ReactNode
}

/** What has just happened, and on small screens also how much longer the game lasts. */
export default function TopBar({ game, state, due, children }: Props) {
  return (
    <header className="absolute top-2 left-1/2 z-25 flex w-[calc(100%-24.5rem)] max-w-2xl -translate-x-1/2 items-center gap-2 landscape:max-[44rem]:w-[calc(100%-21.5rem)] lg:w-[calc(100%-32rem)] portrait:top-32 portrait:w-[calc(100%-1rem)] portrait:min-[472px]:top-41 portrait:flex-wrap portrait:justify-end">
      <div data-admin-door className="sheet flex h-13 portrait:h-12 min-w-0 flex-1 items-center gap-3 rounded-full px-5 outline-offset-[-6px] landscape:max-lg:gap-2 landscape:max-lg:px-4 portrait:flex-none portrait:basis-full">
        <MatchClock startedAt={game.matchStartedAt} limitSec={state.rules.matchDurationSec} stoppedAt={game.clocksStoppedAt} />
        <Headline item={useTicker(due)} state={state} myId={game.myId!} />
      </div>
      <div className="flex flex-none gap-1.5">{children}</div>
    </header>
  )
}

/** Large screens show it on the board, where it is easy to read; there, this one is only for screen readers. */
function MatchClock({ startedAt, limitSec, stoppedAt }: { startedAt: number | null; limitSec: number | null; stoppedAt: number | null }) {
  const seconds = useMatchSeconds(startedAt, limitSec, stoppedAt)
  if (seconds === null) return null
  const isEnding = limitSec !== null && seconds < ENDING_SEC
  return (
    <p
      role="timer"
      aria-label={limitSec === null ? 'Trận đấu đã qua' : 'Trận đấu còn'}
      title={limitSec === null ? 'Đã chơi được chừng này, không giới hạn giờ' : 'Thời gian còn lại của trận'}
      className={`flex flex-none items-center gap-1.5 text-lg font-extrabold tabular-nums lg:sr-only ${isEnding ? 'text-brick' : ''}`}
    >
      <Timer aria-hidden size={18} strokeWidth={2.5} className="landscape:max-lg:hidden" />
      {clockText(seconds)}
    </p>
  )
}

function Headline({ item, state, myId }: { item: NewsItem | undefined; state: GameState; myId: string }) {
  const event = item?.event
  const Icon = event && ICONS[event.kind]
  const player = event && state.players.find((p) => p.id === event.playerId)
  return (
    <div aria-live="polite" className="min-w-0 flex-1">
      {!event && <p className="text-[15px] font-bold lg:text-[17px]">Lượt {state.turn}</p>}
      {event && Icon && (
        <p key={item.id} className="flex items-center gap-2.5 motion-safe:animate-roll-in">
          <span
            aria-hidden
            className="grid size-9 flex-none landscape:max-lg:hidden place-items-center rounded-full border-[3px] bg-[#fffdf8]"
            style={{ borderColor: player && TOKEN_INK[player.token].primary }}
          >
            <Icon size={19} strokeWidth={2.2} />
          </span>
          {/* Capitals with two marks reach above their line, where the clamp would cut them off. */}
          <span className="-mt-1 line-clamp-2 pt-1 text-[15px] leading-[1.15] lg:text-[17px] landscape:max-lg:text-sm landscape:max-lg:leading-[1.15]">
            {whoseNews(event, state, myId)} <b className="font-extrabold">{headlineOf(event, state, myId)}</b>
            <span className="sr-only">. {spotlightOf(event, undefined, state, myId)?.story}</span>
          </span>
        </p>
      )}
    </div>
  )
}
