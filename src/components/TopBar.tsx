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
  ZapOff,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { GameEvent, GameState } from '../engine/types'
import { useSecondsLeft, useTicker } from '../hooks/useClock'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import type { NewsItem } from '../network/multiplayerGame'
import { SEAT_INK } from '../scene/print'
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
}

interface Props {
  game: Multiplayer
  state: GameState
  due: NewsItem[]
  /** Buttons to the right of the news, or below them on an upright phone. */
  children: ReactNode
}

/** How much longer the game lasts, and what has just happened in it. */
export default function TopBar({ game, state, due, children }: Props) {
  return (
    // Its menus come down over everything but the cards that announce something.
    <header className="absolute top-2 left-1/2 z-25 flex w-[calc(100%-23.5rem)] max-w-2xl -translate-x-1/2 items-center gap-2 lg:w-[calc(100%-32rem)] portrait:top-26 portrait:w-[calc(100%-1rem)] portrait:flex-wrap portrait:justify-end">
      <div className="sheet flex h-13 min-w-0 flex-1 items-center gap-3 rounded-full px-5 outline-offset-[-6px] portrait:flex-none portrait:basis-full">
        <MatchClock endsAt={game.matchEndsAt} max={state.rules.matchDurationSec} />
        <Headline item={useTicker(due)} state={state} myId={game.myId!} />
      </div>
      <div className="flex flex-none gap-1.5">{children}</div>
    </header>
  )
}

function MatchClock({ endsAt, max }: { endsAt: number | null; max: number }) {
  const left = useSecondsLeft(endsAt)
  if (left === null) return null
  const seconds = Math.min(left, max)
  return (
    <p
      role="timer"
      aria-label="Trận đấu còn"
      title="Thời gian còn lại của trận"
      className={`flex flex-none items-center gap-1.5 text-lg font-extrabold tabular-nums ${seconds <= 60 ? 'text-brick' : ''}`}
    >
      <Timer aria-hidden size={18} strokeWidth={2.5} />
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </p>
  )
}

function Headline({ item, state, myId }: { item: NewsItem | undefined; state: GameState; myId: string }) {
  const event = item?.event
  const Icon = event && ICONS[event.kind]
  return (
    <div aria-live="polite" className="min-w-0 flex-1">
      {!event && <p className="text-[15px] font-bold lg:text-[17px]">Lượt {state.turn}</p>}
      {event && Icon && (
        <p key={item.id} className="flex items-center gap-2.5 motion-safe:animate-roll-in">
          <span
            aria-hidden
            className="grid size-9 flex-none place-items-center rounded-full border-[3px] bg-[#fffdf8]"
            style={{ borderColor: SEAT_INK[state.players.findIndex((p) => p.id === event.playerId)] }}
          >
            <Icon size={19} strokeWidth={2.2} />
          </span>
          <span className="line-clamp-2 text-[15px] leading-[1.15] lg:text-[17px]">
            {whoseNews(event, state, myId)} <b className="font-extrabold">{headlineOf(event, state, myId)}</b>
            <span className="sr-only">. {spotlightOf(event, undefined, state, myId)?.story}</span>
          </span>
        </p>
      )}
    </div>
  )
}
