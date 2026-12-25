import { ArrowRightLeft, Dices } from 'lucide-react'
import { OWNABLE_TILES } from '../engine/boardData'
import { activePlayerId } from '../engine/reducer'
import type { GameState } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { OFFER_MS } from '../network/hostRoom'
import { TURN_SEC } from '../network/pace'
import Countdown from './Countdown'
import OfferButtons from './OfferButtons'
import { doingOf, offersFor, situation } from './tableTalk'
import TokenFigure from './TokenFigure'

interface Props {
  game: Multiplayer
  state: GameState
  /** What brings back a decision that has been put aside, if there is one. */
  folded: { label: string; onOpen: () => void } | null
  /** For picking what to sell or to pawn on the board, unless there is nothing of the kind. */
  raising: { isOn: boolean; onFlip: () => void } | null
  /** Starts an offer to somebody, unless that is not possible now. */
  onTrade: (() => void) | null
  /** Next to an open deed, a phone has no room for more than the button. */
  isCrowded: boolean
}

/** In the middle of the board: the next thing to do, or whom everybody is waiting for. */
export default function TurnPrompt({ game, state, folded, raising, onTrade, isCrowded }: Props) {
  const { phase, players, doublesCount, properties } = state
  const myId = game.myId!
  const actor = players.find((p) => p.id === activePlayerId(state))!
  const clock = state.trade
    ? { endsAt: game.offerEndsAt, stoppedAt: game.clocksStoppedAt, max: OFFER_MS / 1000 }
    : { endsAt: game.turnEndsAt, stoppedAt: game.clocksStoppedAt, max: TURN_SEC[phase] }

  // The result can be looked at again whoever was on turn when the game ended.
  if (actor.id !== myId && !folded) {
    const doing = doingOf(state, myId)
    if (!doing) return null
    return (
      <p className="sheet flex max-w-80 items-center gap-2 rounded-full py-1.5 pr-5 pl-3 text-left leading-tight outline-offset-[-5px] motion-safe:animate-lay-down">
        <TokenFigure token={actor.token} className="w-10 flex-none" />
        <span className="min-w-0">
          <b className="font-extrabold">{actor.name}</b> {doing}
        </span>
        <Countdown {...clock} className="ml-1 min-w-7 text-right text-2xl font-extrabold text-brick" />
      </p>
    )
  }

  const offers = offersFor(state, myId)
  const main = offers.find((offer) => offer.isMain)
  const next = folded ?? (main && { label: main.label, onOpen: () => game.play(main.move) })
  const isRaising = raising?.isOn ?? false
  // While somebody picks a tile, there is nothing else to do, and the price tags need the room on the board.
  const button = raising?.isOn ? { label: 'Xong', onOpen: raising.onFlip } : next
  if (!button) return null
  const isWorthSaying =
    phase === 'ROLL' ? actor.inJail || doublesCount > 0 : OWNABLE_TILES.some((i) => properties[i].ownerId === myId)
  return (
    <div className={`flex items-center gap-3 motion-safe:animate-lay-down ${isRaising ? 'landscape:self-end' : 'flex-col portrait:gap-2'}`}>
      <button
        type="button"
        disabled={game.isBlocked}
        className="btn btn-brick pointer-events-auto min-h-13 rounded-full px-6 text-lg font-extrabold whitespace-nowrap lg:min-h-15 lg:px-8 lg:text-xl"
        onClick={button.onOpen}
      >
        {phase === 'ROLL' && !isRaising && <Dices aria-hidden size={24} />}
        <span>
          {button.label} <Countdown {...clock} before="(" after="s)" />
        </span>
      </button>
      {(isRaising || (!folded && isWorthSaying)) && (
        <p
          className={`slip px-3 py-2 text-sm leading-snug font-bold text-balance lg:max-w-72 lg:text-[15px] ${isRaising ? '-order-1 max-w-48' : 'max-w-64 portrait:-order-1 portrait:max-w-full'} ${isCrowded ? 'max-lg:hidden' : ''}`}
        >
          {isRaising ? 'Bấm bảng giá để bán nhà hoặc thế chấp.' : situation(state, myId)}
        </p>
      )}
      {!isRaising && (
        <div className="flex flex-wrap justify-center gap-x-2 gap-y-2.5 lg:gap-x-3">
          <OfferButtons game={game} offers={offers.filter((offer) => offer !== main)} />
          {onTrade && (
            <button
              type="button"
              className={`btn pointer-events-auto landscape:max-lg:px-2.5 low:px-2.5 ${isCrowded ? 'max-lg:hidden' : ''}`}
              onClick={onTrade}
            >
              <ArrowRightLeft aria-hidden size={18} />
              Giao dịch
            </button>
          )}
          {raising && (
            <button
              type="button"
              className={`btn pointer-events-auto landscape:max-lg:px-2.5 low:px-2.5 ${isCrowded ? 'max-lg:hidden' : ''}`}
              onClick={raising.onFlip}
            >
              Bán nhà / Thế chấp
            </button>
          )}
        </div>
      )}
    </div>
  )
}
