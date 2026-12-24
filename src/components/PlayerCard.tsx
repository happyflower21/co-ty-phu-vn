import { Lock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { OWNABLE_TILES } from '../engine/boardData'
import { activePlayerId, completeColors, WINNING_COLORS } from '../engine/reducer'
import type { GameState } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import type { Presence } from '../network/protocol'
import { inkOf, money, SEAT_INK } from '../scene/print'
import PresenceDot from './PresenceDot'
import TokenFigure from './TokenFigure'

const PRESENCE: Record<Presence, string> = {
  ONLINE: 'Online',
  OFFLINE: 'Mất kết nối',
  STAND_IN: 'Máy đang chơi hộ',
}

const COUNT_MS = 700

interface Props {
  game: Multiplayer
  state: GameState
  seat: number
  /** Classes for where the card is, and for where money flies next to it. */
  corner: { card: string; money: string }
}

export default function PlayerCard({ game, state, seat, corner }: Props) {
  const { id, name, token, bot, cash, inJail, bankrupt } = state.players[seat]
  const deeds = OWNABLE_TILES.filter((i) => state.properties[i].ownerId === id)
  const presence = game.roomCode && !bot ? game.presence[id] : null
  const isOnTurn = state.phase !== 'GAME_OVER' && id === activePlayerId(state)
  // On an upright phone, where a taller card would cover the bar, icons have to do.
  const status = 'text-sm leading-tight font-bold portrait:max-sm:sr-only'
  return (
    <li
      aria-current={isOnTurn}
      style={{ borderColor: SEAT_INK[seat] }}
      className={`sheet absolute flex w-44 items-center gap-2 border-l-8 py-2 pr-3 pl-2 shadow-card ring-brass aria-[current=true]:ring-4 lg:w-60 lg:py-3 portrait:w-[calc(50%-0.75rem)] portrait:max-w-60 portrait:max-sm:gap-1.5 portrait:max-sm:pr-2 ${corner.card} ${bankrupt ? 'text-ink-soft grayscale' : ''}`}
    >
      <TokenFigure token={token} className="w-11 flex-none lg:w-16" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] leading-tight font-bold lg:text-base">
          {presence && <PresenceDot isOnline={presence === 'ONLINE'} />}
          {inJail && <Lock aria-hidden size={16} strokeWidth={3} className="mr-1 mb-0.5 hidden text-brick portrait:max-sm:inline" />}
          {name}
          {id === game.myId && ' (bạn)'}
        </p>
        <p className="text-xl leading-tight font-extrabold tabular-nums lg:text-2xl">
          {bankrupt ? 'Phá sản' : <Cash amount={cash} />}
        </p>
        {!bankrupt && (
          <p className="text-[13px] leading-tight font-bold whitespace-nowrap lg:text-sm">
            {completeColors(state, id).length}/{WINNING_COLORS} nhóm màu
          </p>
        )}
        {inJail && <p className={`${status} text-brick`}>Đang ngồi tù</p>}
        {presence && presence !== 'ONLINE' && <p className={`${status} text-brick`}>{PRESENCE[presence]}</p>}
        <p className="sr-only">{deeds.length} ô đất</p>
        <ul aria-hidden className="mt-1 flex flex-wrap gap-0.5">
          {deeds.map((i) => {
            const color = inkOf(i)
            const { mortgaged } = state.properties[i]
            return (
              <li
                key={i}
                className="h-3 w-2 rounded-[2px] border-2"
                style={{ borderColor: color, background: mortgaged ? undefined : color }}
              />
            )
          })}
        </ul>
      </div>
      <MoneyInFlight cash={cash} className={corner.money} />
    </li>
  )
}

/** Runs up or down to a new amount. */
function Cash({ amount }: { amount: number }) {
  const [shown, setShown] = useState(amount)
  const onScreen = useRef(amount)
  useEffect(() => {
    const from = onScreen.current
    if (from === amount) return
    const startsAt = performance.now()
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = requestAnimationFrame(function count(now) {
      const t = isCalm ? 1 : Math.min(Math.max((now - startsAt) / COUNT_MS, 0), 1)
      onScreen.current = Math.round(from + (amount - from) * (1 - (1 - t) ** 3))
      setShown(onScreen.current)
      if (t < 1) frame = requestAnimationFrame(count)
    })
    return () => cancelAnimationFrame(frame)
  }, [amount])
  return (
    <>
      <span aria-hidden>{money(shown)}</span>
      <span className="sr-only">{money(amount)}</span>
    </>
  )
}

/** Every change of somebody's cash, for a moment. */
function MoneyInFlight({ cash, className }: { cash: number; className: string }) {
  const [seen, setSeen] = useState(cash)
  const [changes, setChanges] = useState<{ id: number; amount: number }[]>([])
  if (cash !== seen) {
    setSeen(cash)
    setChanges([...changes, { id: (changes.at(-1)?.id ?? 0) + 1, amount: cash - seen }])
  }
  return (
    <ul aria-hidden className={`pointer-events-none absolute z-10 grid gap-1 ${className}`}>
      {changes.map(({ id, amount }) => (
        <li
          key={id}
          className={`animate-float-off rounded-full border-2 bg-paper px-3 py-0.5 text-lg font-extrabold whitespace-nowrap tabular-nums shadow-card motion-reduce:animate-show-by lg:text-xl ${amount > 0 ? 'border-leaf text-leaf' : 'border-brick text-brick'}`}
          onAnimationEnd={() => setChanges((all) => all.filter((change) => change.id !== id))}
        >
          {amount > 0 ? '+' : '-'}
          {money(Math.abs(amount))}
        </li>
      ))}
    </ul>
  )
}
