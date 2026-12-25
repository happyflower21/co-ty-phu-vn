import { ArrowRightLeft, Minus, Plus, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { BOARD, deedAt, OWNABLE_TILES } from '../engine/boardData'
import { playersInGame, tradeAnswererId, tradeSideError, tradeSidesOf } from '../engine/reducer'
import type { GameEvent, GameState, Player, TradeOffer, TradeSide } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { OFFER_MS } from '../network/hostRoom'
import { TURN_SEC } from '../network/pace'
import { inkOf, money } from '../scene/print'
import Countdown from './Countdown'
import Seal from './Seal'
import { nameFor, upperFirst } from './tableTalk'
import TokenFigure from './TokenFigure'
import { consequencesOf, draftError, NOTHING, sideValue, type Consequence, type Draft, type Terms } from './tradeTalk'

const CASH_STEP = 50
const COUNTDOWN = 'flex-none rounded-full border-2 border-brick px-2.5 py-0.5 text-lg font-extrabold text-brick'

/** Cream paper on a wooden board, as at the notary's. */
function Contract({ children, className, label }: { children: ReactNode; className: string; label: string }) {
  const dialog = useRef<HTMLElement>(null)
  useEffect(() => dialog.current?.focus({ preventScroll: true }), [])
  return (
    <section
      ref={dialog}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      className={`wood-rim flex flex-col rounded-xl p-1.5 motion-safe:animate-lay-down ${className}`}
    >
      <div className="game-card relative flex min-h-0 flex-1 flex-col gap-2 overflow-hidden px-3 pt-2.5 pb-3 sm:px-4">{children}</div>
    </section>
  )
}

function Consequences({ list }: { list: Consequence[] }) {
  return (
    <ul aria-live="polite" className="grid gap-1 empty:hidden">
      {list.map(({ text, tone }) => (
        <li
          key={text}
          className={`flex items-start gap-1.5 rounded-md px-2 py-1 text-sm leading-snug font-bold ${tone === 'GOOD' ? 'bg-leaf/12 text-leaf' : tone === 'ALARM' ? 'bg-brick text-paper' : 'bg-brick/10 text-brick'}`}
        >
          {tone !== 'GOOD' && <TriangleAlert aria-hidden size={16} strokeWidth={2.5} className="mt-px flex-none" />}
          {text}
        </li>
      ))}
    </ul>
  )
}

const Total = ({ label, side }: { label: string; side: TradeSide }) => (
  <p className="sticky bottom-0 mt-auto flex flex-wrap items-baseline justify-between gap-x-2 border-t-2 border-dashed border-print bg-[#fcf6e9] pt-1 text-sm">
    {label}
    <b className="text-lg leading-tight font-extrabold tabular-nums">{money(sideValue(side))}</b>
  </p>
)

/** Writing an offer: what I hand over on the left, what I want for it on the right. */
export function TradeDraft(props: { game: Multiplayer; state: GameState; draft: Draft; onChange: (draft: Draft | null) => void }) {
  const { game, state, draft, onChange } = props
  const { toId, terms, counterTo } = draft
  const myId = game.myId!
  const [me, other] = [myId, toId].map((id) => state.players.find((p) => p.id === id)!)
  const rivals = playersInGame(state).filter((p) => p !== me)
  const isEmpty = sideValue(terms.give) + sideValue(terms.receive) === 0
  const error = draftError(state, myId, draft)
  const change = (part: Partial<Terms>) => onChange({ ...draft, terms: { ...terms, ...part } })
  const send = () => {
    const move = counterTo ? { type: 'COUNTER_TRADE' as const, tradeId: counterTo, ...terms } : { type: 'PROPOSE_TRADE' as const, toId, ...terms }
    if (game.play(move)) onChange(null)
  }
  return (
    <Contract
      label="Hợp đồng đổi đất"
      className="absolute z-28 landscape:inset-y-1 landscape:lg:inset-y-auto landscape:lg:top-1/2 landscape:lg:right-2 landscape:lg:max-h-[calc(100%-1rem)] landscape:lg:w-[31rem] landscape:lg:-translate-y-1/2 landscape:max-lg:left-1/2 landscape:max-lg:w-[min(42rem,calc(100%-1rem))] landscape:max-lg:-translate-x-1/2 portrait:inset-x-2 portrait:bottom-2 portrait:mx-auto portrait:max-h-[calc(100%-1rem)] portrait:max-w-xl"
    >
      <header className="flex items-center gap-2">
        <Seal words={['CỜ', 'TỶ PHÚ']} className="size-11 flex-none -rotate-8 landscape:max-lg:size-9" />
        <h2 className="min-w-0 flex-1 text-lg leading-tight font-extrabold sm:text-xl">{counterTo ? 'Trả giá lại' : 'Hợp đồng đổi đất'}</h2>
        <Countdown
          endsAt={counterTo ? game.offerEndsAt : game.turnEndsAt}
          stoppedAt={game.clocksStoppedAt}
          max={counterTo ? OFFER_MS / 1000 : TURN_SEC[state.phase]}
          after="s"
          className={COUNTDOWN}
        />
        <button type="button" title="Đóng" aria-label="Đóng" className="btn btn-switch flex-none" onClick={() => onChange(null)}>
          <X aria-hidden size={20} />
        </button>
      </header>

      {!counterTo && rivals.length > 1 && (
        <div role="radiogroup" aria-label="Đổi với ai" className="flex gap-2">
          {rivals.map(({ id, name, token }) => (
            <label
              key={id}
              className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md border-2 border-print bg-[#fffdf8] px-1.5 text-sm leading-tight font-bold has-checked:border-brick has-checked:bg-[#fbeee0] has-focus-visible:outline-3 has-focus-visible:outline-offset-2"
            >
              <input
                type="radio"
                name="rival"
                className="sr-only"
                checked={id === toId}
                onChange={() => onChange({ ...draft, toId: id, terms: { ...terms, receive: NOTHING } })}
              />
              <TokenFigure token={token} className="w-7 flex-none" />
              <span className="min-w-0 truncate">{name}</span>
            </label>
          ))}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-x-3 overflow-y-auto overscroll-contain sm:gap-x-4">
        <Side title="Bạn đưa ra" total="Tổng giá trị đề nghị" state={state} owner={me} side={terms.give} onChange={(give) => change({ give })} />
        <Side
          title="Bạn muốn nhận"
          total="Tổng giá trị yêu cầu"
          state={state}
          owner={other}
          side={terms.receive}
          onChange={(receive) => change({ receive })}
        />
      </div>

      <Consequences list={isEmpty ? [] : consequencesOf(state, myId, toId, terms)} />
      {error && !isEmpty && <p className="text-sm font-bold text-brick">{error}</p>}
      <button type="button" className="btn btn-brick mx-0.5 mb-1 flex-none rounded-full text-lg" disabled={error !== null || game.isBlocked} onClick={send}>
        <ArrowRightLeft aria-hidden size={20} />
        {isEmpty ? 'Chọn đất hoặc tiền để đổi' : `Gửi ${other.name}`}
      </button>
    </Contract>
  )
}

function Side(props: {
  title: string
  total: string
  state: GameState
  owner: Player
  side: TradeSide
  onChange: (side: TradeSide) => void
}) {
  const { title, total, state, owner, side, onChange } = props
  const tiles = OWNABLE_TILES.filter((tile) => state.properties[tile].ownerId === owner.id)
  const setCash = (cash: number) => onChange({ ...side, cash: Math.min(Math.max(Math.round(cash) || 0, 0), owner.cash) })
  const cards = owner.jailCards.length
  return (
    <section className="flex min-w-0 flex-col gap-2" aria-label={title}>
      <h3 className="flex flex-wrap items-baseline justify-between gap-x-2 leading-tight font-extrabold text-brick">
        {title}
        <span className="text-sm font-bold text-ink-soft max-sm:portrait:w-full">có {money(owner.cash)}</span>
      </h3>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Bớt ${money(CASH_STEP)}`} className="btn btn-switch min-w-9 px-1.5" disabled={side.cash === 0} onClick={() => setCash(side.cash - CASH_STEP)}>
          <Minus aria-hidden size={16} />
        </button>
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Số tiền, nghìn đồng</span>
          <input
            className="field min-h-11 pr-5 pl-1 text-right font-extrabold tabular-nums"
            inputMode="numeric"
            value={side.cash}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setCash(Number(e.target.value.replace(/\D/g, '')))}
          />
          <span aria-hidden className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 font-bold">
            k
          </span>
        </label>
        <button type="button" aria-label={`Thêm ${money(CASH_STEP)}`} className="btn btn-switch min-w-9 px-1.5" disabled={side.cash >= owner.cash} onClick={() => setCash(side.cash + CASH_STEP)}>
          <Plus aria-hidden size={16} />
        </button>
      </div>
      <div className="grid gap-1">
        {tiles.length === 0 && <p className="text-sm text-ink-soft">Chưa có ô đất nào.</p>}
        {tiles.map((tile) => {
          const lock = tradeSideError(state, owner, { ...NOTHING, tiles: [tile] })
          const isIn = side.tiles.includes(tile)
          return (
            <button
              key={tile}
              type="button"
              aria-pressed={isIn}
              disabled={lock !== null}
              title={lock ?? undefined}
              className="group flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border-2 border-print bg-[#fffdf8] py-0.5 pr-1.5 pl-1 text-left text-sm leading-tight disabled:cursor-default disabled:opacity-55 aria-pressed:border-brick aria-pressed:bg-[#fbeee0]"
              onClick={() => onChange({ ...side, tiles: isIn ? side.tiles.filter((t) => t !== tile) : [...side.tiles, tile] })}
            >
              <span aria-hidden className="w-2 flex-none self-stretch rounded-sm" style={{ background: inkOf(tile) }} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold break-words">{BOARD[tile].name}</span>
                {lock && <span className="block text-xs">{state.properties[tile].mortgaged ? 'Đang thế chấp' : 'Nhóm còn nhà'}</span>}
              </span>
              <span className="flex-none font-extrabold tabular-nums">{money(deedAt(tile).price)}</span>
            </button>
          )
        })}
      </div>
      {cards > 0 && (
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm leading-tight font-bold">
          Giấy Thoát Tù {cards > 1 && `(có ${cards})`}
          {cards > 1 ? (
            <select className="field min-h-11 w-16 px-2" value={side.jailCards} onChange={(e) => onChange({ ...side, jailCards: Number(e.target.value) })}>
              {Array.from({ length: cards + 1 }, (_, n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          ) : (
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={side.jailCards > 0}
              onChange={(e) => onChange({ ...side, jailCards: e.target.checked ? 1 : 0 })}
            />
          )}
        </label>
      )}
      <Total label={total} side={side} />
    </section>
  )
}

/** The offer on the table, for the two that it is between: to be signed, turned down, or answered with another one. */
export function TradeOfferPanel(props: { game: Multiplayer; state: GameState; trade: TradeOffer; onCounter: () => void }) {
  const { game, state, trade, onCounter } = props
  const myId = game.myId!
  const otherId = trade.fromId === myId ? trade.toId : trade.fromId
  const other = upperFirst(nameFor(state, myId, otherId))
  const { give, receive } = tradeSidesOf(trade, myId)
  const isAsked = tradeAnswererId(trade) === myId
  const respond = (accept: boolean) => game.play({ type: 'RESPOND_TRADE', tradeId: trade.id, accept })
  return (
    <Contract
      label={isAsked ? `${other} đề nghị đổi đất` : 'Đề nghị của bạn'}
      className="z-10 landscape:absolute landscape:z-27 landscape:bottom-2 landscape:left-1/2 landscape:max-h-[calc(100%-4.5rem)] landscape:w-[calc(100%-24.5rem)] landscape:max-w-2xl landscape:-translate-x-1/2 landscape:max-[44rem]:w-[calc(100%-21.5rem)] landscape:lg:w-[calc(100%-32rem)] portrait:max-h-[60dvh]"
    >
      <header className="flex items-center gap-2">
        <Seal words={isAsked ? ['CHỜ', 'BẠN KÝ'] : ['ĐANG', 'CHỜ KÝ']} className="size-11 flex-none -rotate-8 landscape:max-lg:hidden" />
        <h2 className="min-w-0 flex-1 leading-tight font-extrabold lg:text-lg">
          {isAsked ? `${other} ${trade.isCounter ? 'trả giá lại' : 'muốn đổi với bạn'}` : `Đang đợi ${other} trả lời`}
        </h2>
        <Countdown endsAt={game.offerEndsAt} stoppedAt={game.clocksStoppedAt} max={OFFER_MS / 1000} after="s" className={COUNTDOWN} />
      </header>
      <div className="grid min-h-0 grid-cols-2 gap-x-3 overflow-y-auto sm:gap-x-4">
        <Goods title="Bạn đưa" side={give} />
        <Goods title="Bạn nhận" side={receive} />
      </div>
      <Consequences list={consequencesOf(state, myId, otherId, { give, receive })} />
      <div className="flex flex-none flex-wrap justify-center gap-2 pb-1">
        {isAsked ? (
          <>
            <button type="button" className="btn flex-1 px-2" disabled={game.isBlocked} onClick={() => respond(false)}>
              Từ chối
            </button>
            <button type="button" className="btn flex-1 px-2 whitespace-nowrap" disabled={game.isBlocked} onClick={onCounter}>
              Trả giá lại
            </button>
            <button type="button" className="btn btn-brick flex-[1.3] px-2" disabled={game.isBlocked} onClick={() => respond(true)}>
              Đồng ý
            </button>
          </>
        ) : (
          <button type="button" className="btn px-6" disabled={game.isBlocked} onClick={() => respond(false)}>
            Hủy đề nghị
          </button>
        )}
      </div>
    </Contract>
  )
}

function Goods({ title, side }: { title: string; side: TradeSide }) {
  const { cash, tiles, jailCards } = side
  return (
    <section className="flex min-w-0 flex-col gap-1">
      <h3 className="flex items-baseline justify-between gap-x-2 border-b-2 border-dashed border-print pb-0.5 leading-tight font-extrabold text-brick">
        {title}
        <span className="text-lg leading-tight text-ink tabular-nums">{money(sideValue(side))}</span>
      </h3>
      <ul className="grid gap-0.5 text-sm leading-tight font-bold">
        {tiles.map((tile) => (
          <li key={tile} className="flex min-h-7 items-center gap-1.5">
            <span aria-hidden className="w-2 flex-none self-stretch rounded-sm" style={{ background: inkOf(tile) }} />
            <span className="min-w-0 flex-1 break-words">{BOARD[tile].name}</span>
            <span className="flex-none tabular-nums">{money(deedAt(tile).price)}</span>
          </li>
        ))}
        {cash > 0 && <li>Tiền mặt {money(cash)}</li>}
        {jailCards > 0 && <li>{jailCards} Giấy Thoát Tù</li>}
        {sideValue(side) === 0 && <li className="font-medium text-ink-soft">Không có gì</li>}
      </ul>
    </section>
  )
}

/** Both have signed: the seal comes down once, for everybody to see. */
export function DealSealed({ state, event, myId, showMs }: { state: GameState; event: GameEvent & { kind: 'TRADE' }; myId: string; showMs: number }) {
  const names = [event.playerId, event.toId].map((id) => upperFirst(nameFor(state, myId, id)))
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-[34%] z-29 mx-auto w-max max-w-[calc(100%-1rem)] animate-show-by"
      style={{ animationDuration: `${showMs}ms` }}
    >
      <div className="wood-rim rounded-xl p-1.5">
        <div className="game-card flex items-center gap-4 px-5 py-3">
          <div className="min-w-0">
            <p className="text-xl leading-tight font-extrabold">Đã ký hợp đồng</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 font-bold">
              {names[0]} <ArrowRightLeft size={16} /> {names[1]}
            </p>
          </div>
          <span className="-rotate-12">
            <Seal words={['ĐÃ', 'KÝ KẾT']} className="size-20 motion-safe:animate-stamp motion-safe:[animation-delay:260ms]" />
          </span>
        </div>
      </div>
    </div>
  )
}
