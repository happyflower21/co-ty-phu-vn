import { ChevronDown, Crown, Lock, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BOARD } from '../engine/boardData'
import type { GameState } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { TURN_SEC } from '../network/pace'
import { inkOf, money } from '../scene/print'
import Countdown from './Countdown'
import { colorGoal, LEVEL_NAMES, steepestToll, type Decision } from './tableTalk'

const TITLES: Record<Decision['kind'], (place: string) => string> = {
  BUY: (place) => `Mua ${place}?`,
  UPGRADE: (place) => `Nâng cấp ${place}?`,
  BUYOUT: (place) => `Mua lại ${place}?`,
}

interface Props {
  game: Multiplayer
  state: GameState
  decision: Decision
  /** What the tile looks like at some level, once there is a picture of it. */
  pictureOf: (level: number) => string | undefined
  onFold: () => void
  /** For picking on the board what to sell or to pawn, unless there is nothing of the kind. */
  onRaise: (() => void) | null
}

/**
 * Buying or building on the tile that this player has landed on, which stays in sight next to it.
 * Everything around it stays within reach, because short of money one may want to pawn something first.
 */
export default function PropertyActionModal({ game, state, decision, pictureOf, onFold, onRaise }: Props) {
  const { kind, tile, cash, owner, options, skip } = decision
  const [picked, setPicked] = useState(0)
  const { level, price, rent, payback, move, isAffordable } = options[picked]
  const dialog = useRef<HTMLElement>(null)
  useEffect(() => dialog.current?.focus({ preventScroll: true }), [])
  const picture = pictureOf(level)
  const goal = colorGoal(state, game.myId!, tile)
  const left = cash - price
  const toll = steepestToll(state, game.myId!)
  const action =
    kind === 'BUY' ? 'Mua ngay' : kind === 'BUYOUT' ? 'Mua lại' : `${level === 3 ? 'Xây Khách sạn' : 'Nâng lên'} Cấp\u00a0${level}`

  return (
    <section
      ref={dialog}
      role="dialog"
      aria-labelledby="decision"
      tabIndex={-1}
      className="sheet absolute z-26 grid max-h-[calc(100%-1rem)] gap-3 overflow-y-auto px-5 pt-4 pb-6 motion-safe:animate-lay-down sm:px-6 landscape:top-1/2 landscape:-translate-y-1/2 landscape:lg:left-[calc(50%+4.5rem)] landscape:lg:w-[27rem] landscape:max-lg:left-1/2 landscape:max-lg:w-[min(43rem,calc(100%-1rem))] landscape:max-lg:-translate-x-1/2 portrait:inset-x-2 portrait:bottom-2 portrait:mx-auto portrait:max-w-xl landscape:max-lg:grid-cols-[15rem_1fr] landscape:max-lg:gap-x-5 landscape:max-lg:gap-y-2 landscape:max-lg:py-3"
    >
      <header className="flex items-center gap-2.5 landscape:max-lg:col-span-2">
        <span aria-hidden className="size-5 flex-none rounded-full border-2 border-ink" style={{ background: inkOf(tile) }} />
        <h2 id="decision" className="min-w-0 flex-1 text-xl leading-tight font-extrabold">
          {TITLES[kind](BOARD[tile].name)}
        </h2>
        <Countdown
          endsAt={game.turnEndsAt}
          stoppedAt={game.clocksStoppedAt}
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

      <div className="grid h-26 low:hidden place-items-center overflow-hidden rounded-md bg-river-deep sm:h-42 landscape:max-lg:h-full landscape:max-lg:min-h-18 [@media(width>=64rem)and(height<50rem)]:h-28">
        {picture && (
          <img src={picture} alt="" className={BOARD[tile].kind === 'STREET' ? 'size-full object-cover' : 'h-4/5 sm:h-28'} />
        )}
      </div>

      {goal && kind !== 'UPGRADE' && (
        <p
          className={`flex items-start gap-2 rounded-md border-2 px-2.5 py-1.5 text-[15px] leading-snug font-bold landscape:max-lg:text-sm ${goal.missing.length === 0 ? 'border-leaf bg-leaf/12' : 'border-print bg-[#fffdf8]'}`}
        >
          <Crown aria-hidden size={18} strokeWidth={2.4} className={`mt-px flex-none ${goal.missing.length === 0 ? 'text-leaf' : 'text-ink-soft'}`} />
          {goal.missing.length === 0
            ? `Có ô này là trọn nhóm ${goal.color}: tiền thuê gấp đôi, được xây Khách sạn!`
            : `Trọn nhóm ${goal.color} thì tiền thuê gấp đôi. Sau ô này còn thiếu ${goal.missing.join(', ')}.`}
        </p>
      )}

      <div className="grid gap-3 landscape:max-lg:col-start-2 landscape:max-lg:row-span-2 landscape:max-lg:row-start-2 landscape:max-lg:gap-2">
        {options.length > 1 && (
          <fieldset className="grid min-w-0 grid-cols-3 grid-rows-[auto_auto_auto_auto_auto] gap-x-2">
            <legend className="sr-only">Mua tới cấp nào</legend>
            {options.map((option, i) => (
              <label
                key={option.level}
                className="relative row-span-5 grid cursor-pointer grid-rows-subgrid content-center rounded-md border-2 border-print bg-[#fffdf8] px-1 py-2 text-center leading-tight landscape:max-lg:py-1 has-checked:border-brick has-checked:bg-[#fbeee0] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-disabled:cursor-default has-disabled:opacity-50"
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
                <span className="pt-1 text-lg leading-tight font-extrabold tabular-nums landscape:max-lg:pt-0">{money(option.price)}</span>
                <span className="text-sm font-medium text-brick" title="Phụ phí khi xây ngay lúc mua">
                  {option.surcharge > 0 && `Gồm phí ${money(option.surcharge)}`}
                </span>
                <span className="pt-0.5 text-sm font-bold">Thuê {option.rent}</span>
                <span className="text-[13px] roomy:text-sm">~{option.payback} lần hoàn vốn</span>
                {i > 0 && !option.isAffordable && <Lock aria-label="Không đủ tiền" size={18} className="absolute top-1.5 right-1.5" />}
              </label>
            ))}
          </fieldset>
        )}

        {/* A phone has no room to say again what the options say. */}
        <p className={`leading-snug ${options.length > 1 ? `landscape:max-lg:hidden ${isAffordable ? 'low:hidden' : ''}` : ''}`}>
          {owner && `Ô này đang của ${owner}${level > 0 ? `, mua lại được cả ${LEVEL_NAMES[level].toLowerCase()}` : ''}. `}
          {isAffordable
            ? `Người khác dừng ở đây phải trả bạn ${rent}, thu khoảng ${payback} lần là hoàn vốn.`
            : onRaise
              ? 'Bạn thế chấp bớt đất để có tiền mua, hoặc đem ô này ra đấu giá.'
              : 'Bạn chưa đủ tiền mua, đem ô này ra đấu giá nhé.'}
        </p>

        <dl className="grid grid-cols-2 gap-x-4 text-[15px]">
          <dt>Đang có</dt>
          <dt>Còn lại sau khi {kind === 'UPGRADE' ? 'xây' : 'mua'}</dt>
          <dd className="text-xl leading-tight font-extrabold tabular-nums">{money(cash)}</dd>
          <dd className={`text-xl leading-tight font-extrabold tabular-nums ${isAffordable ? '' : 'text-brick'}`}>
            {isAffordable ? money(left) : `Thiếu ${money(-left)}`}
          </dd>
        </dl>
      </div>

      {isAffordable && left < toll.amount && (
        <p className="flex items-start gap-2 text-[15px] leading-snug font-bold text-brick landscape:max-lg:self-center landscape:max-lg:text-sm">
          <TriangleAlert aria-hidden size={18} strokeWidth={2.4} className="mt-px flex-none" />
          Còn quá ít tiền: lượt sau lỡ dừng ở {toll.place} là phải trả {money(toll.amount)}.
        </p>
      )}

      <div className="flex gap-3 landscape:max-lg:col-start-2">
        <button type="button" className="btn flex-none rounded-full px-6" disabled={game.isBlocked} onClick={() => game.play(skip.move)}>
          {skip.label}
        </button>
        {isAffordable || !onRaise ? (
          <button
            type="button"
            className="btn btn-brick flex-1 rounded-full text-lg"
            disabled={game.isBlocked || !isAffordable}
            onClick={() => game.play(move)}
          >
            {action} (-{money(price)})
          </button>
        ) : (
          <button type="button" className="btn btn-brick flex-1 rounded-full px-3 text-lg whitespace-nowrap" disabled={game.isBlocked} onClick={onRaise}>
            Bán nhà / Thế chấp
          </button>
        )}
      </div>
    </section>
  )
}
