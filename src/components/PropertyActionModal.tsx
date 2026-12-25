import { ChevronDown, Lock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BOARD } from '../engine/boardData'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { TURN_SEC } from '../network/pace'
import { inkOf, money } from '../scene/print'
import Countdown from './Countdown'
import { LEVEL_NAMES, type Decision } from './tableTalk'

const TITLES: Record<Decision['kind'], (place: string) => string> = {
  BUY: (place) => `Mua ${place}?`,
  UPGRADE: (place) => `Nâng cấp ${place}?`,
  BUYOUT: (place) => `Mua lại ${place}?`,
}

interface Props {
  game: Multiplayer
  decision: Decision
  /** What the tile looks like at some level, once there is a picture of it. */
  pictureOf: (level: number) => string | undefined
  onFold: () => void
}

/**
 * Buying or building on the tile that this player has landed on, which stays in sight next to it.
 * Everything around it stays within reach, because short of money one may want to pawn something first.
 */
export default function PropertyActionModal({ game, decision, pictureOf, onFold }: Props) {
  const { kind, tile, cash, owner, options, skip } = decision
  const [picked, setPicked] = useState(0)
  const { level, price, rent, move, isAffordable } = options[picked]
  const dialog = useRef<HTMLElement>(null)
  useEffect(() => dialog.current?.focus({ preventScroll: true }), [])
  const picture = pictureOf(level)
  const action =
    kind === 'BUY' ? 'Mua ngay' : kind === 'BUYOUT' ? 'Mua lại' : `${level === 3 ? 'Xây Khách sạn' : 'Nâng lên'} Cấp\u00a0${level}`

  return (
    <section
      ref={dialog}
      role="dialog"
      aria-labelledby="decision"
      tabIndex={-1}
      className="sheet absolute z-26 grid gap-3 px-5 pt-4 pb-6 motion-safe:animate-lay-down sm:px-6 landscape:top-1/2 landscape:max-h-[calc(100dvh-1rem)] landscape:-translate-y-1/2 landscape:overflow-y-auto landscape:lg:left-[calc(50%+4.5rem)] landscape:lg:w-[27rem] landscape:max-lg:left-1/2 landscape:max-lg:w-[40rem] landscape:max-lg:-translate-x-1/2 portrait:inset-x-2 portrait:bottom-2 portrait:mx-auto portrait:max-w-xl landscape:max-lg:grid-cols-[13rem_1fr] landscape:max-lg:gap-x-5 landscape:max-lg:gap-y-2 landscape:max-lg:py-3"
    >
      <header className="flex items-center gap-2.5 landscape:max-lg:col-span-2">
        <span aria-hidden className="size-5 flex-none rounded-full border-2 border-ink" style={{ background: inkOf(tile) }} />
        <h2 id="decision" className="min-w-0 flex-1 text-xl leading-tight font-extrabold">
          {TITLES[kind](BOARD[tile].name)}
        </h2>
        <Countdown
          endsAt={game.turnEndsAt}
          max={TURN_SEC.ACTION}
          after="s"
          className="rounded-full border-2 border-brick px-3 py-0.5 text-lg font-extrabold text-brick"
        />
        <button
          type="button"
          title="Thu gọn để xem bàn cờ"
          aria-label="Thu gọn để xem bàn cờ"
          className="btn btn-switch flex-none"
          onClick={onFold}
        >
          <ChevronDown aria-hidden size={20} />
        </button>
      </header>

      <div className="grid h-26 low:hidden place-items-center overflow-hidden rounded-md bg-river-deep sm:h-42 landscape:max-lg:row-span-3 landscape:max-lg:h-full">
        {picture && (
          <img src={picture} alt="" className={BOARD[tile].kind === 'STREET' ? 'size-full object-cover' : 'h-4/5 sm:h-28'} />
        )}
      </div>

      {options.length > 1 && (
        <fieldset className="grid min-w-0 grid-cols-3 grid-rows-[auto_auto_auto_auto] gap-x-2">
          <legend className="sr-only">Mua tới cấp nào</legend>
          {options.map((option, i) => (
            <label
              key={option.level}
              className="relative row-span-4 grid cursor-pointer grid-rows-subgrid content-center rounded-md border-2 border-print bg-[#fffdf8] px-1.5 py-2 text-center leading-tight has-checked:border-brick has-checked:bg-[#fbeee0] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-disabled:cursor-default has-disabled:opacity-50"
            >
              <input
                type="radio"
                name="level"
                className="sr-only"
                checked={i === picked}
                // The cheapest one stays, to have something to look at.
                disabled={i > 0 && !option.isAffordable}
                onChange={() => setPicked(i)}
              />
              <span className="text-[15px] font-bold">
                {i > 0 && <span className="block">Cấp {option.level}</span>}
                {LEVEL_NAMES[option.level]}
              </span>
              <span className="pt-1 text-lg font-extrabold tabular-nums">{money(option.price)}</span>
              <span className="text-sm font-medium text-brick">
                {option.surcharge > 0 && `Phụ phí +${money(option.surcharge)}`}
              </span>
              <span className="pt-0.5 text-sm">Thuê {option.rent}</span>
              {i > 0 && !option.isAffordable && <Lock aria-label="Không đủ tiền" size={18} className="absolute top-1.5 right-1.5" />}
            </label>
          ))}
        </fieldset>
      )}

      {/* A phone held sideways has no room to say again what the options say. */}
      <p className={`leading-snug ${options.length > 1 && isAffordable ? '[@media(height<23rem)]:hidden' : ''}`}>
        {owner && `Ô này đang của ${owner}${level > 0 ? `, mua lại được cả ${LEVEL_NAMES[level].toLowerCase()}` : ''}. `}
        {isAffordable
          ? `Người khác dừng ở đây phải trả bạn ${rent}.`
          : 'Bạn thế chấp bớt đất để có tiền mua, hoặc đem ô này ra đấu giá.'}
      </p>

      <dl className="grid grid-cols-2 gap-x-4 text-[15px]">
        <dt>Đang có</dt>
        <dt>Còn lại sau khi {kind === 'UPGRADE' ? 'xây' : 'mua'}</dt>
        <dd className="text-xl leading-tight font-extrabold tabular-nums">{money(cash)}</dd>
        <dd className={`text-xl leading-tight font-extrabold tabular-nums ${isAffordable ? '' : 'text-brick'}`}>
          {isAffordable ? money(cash - price) : `Thiếu ${money(price - cash)}`}
        </dd>
      </dl>

      <div className="flex gap-3 landscape:max-lg:col-start-2">
        <button type="button" className="btn flex-none rounded-full px-6" disabled={game.isBlocked} onClick={() => game.play(skip.move)}>
          {skip.label}
        </button>
        <button
          type="button"
          className="btn btn-brick flex-1 rounded-full text-lg"
          disabled={game.isBlocked || !isAffordable}
          onClick={() => game.play(move)}
        >
          {action} (-{money(price)})
        </button>
      </div>
    </section>
  )
}
