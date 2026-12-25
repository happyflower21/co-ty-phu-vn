import { Bot } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { OWNABLE_TILES } from '../engine/boardData'
import { activePlayerId, completeColors, getFinalRankings, netWorth, WINNING_COLORS } from '../engine/reducer'
import type { ColorGroup, GameState, Token } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { TURN_SEC } from '../network/pace'
import { GROUP_INK, GROUP_NAMES, money, TOKEN_INK } from '../scene/print'
import PingBars from './PingBars'
import { STANDING_NAMES, statusesOf, type Standing, type Status } from './playerStatus'
import TableIcon from './TableIcon'
import { BOT_HABITS } from './tableTalk'
import TokenFigure from './TokenFigure'

const COUNT_MS = 700

interface Props {
  game: Multiplayer
  state: GameState
  seat: number
  /** Classes for where the card is, and for where what it explains comes up next to it. */
  corner: { card: string; tip: string; emote: string }
}

/** Cream paper on a card in the player's own color. Narrow ones, as on phones, do with less of everything. */
export default function PlayerCard({ game, state, seat, corner }: Props) {
  const player = state.players[seat]
  const { id, name, token, bot, cash, bankrupt } = player
  const { primary, tileTint } = TOKEN_INK[token]
  // Whoever is out fades, but the card stays a card: nothing shines through paper.
  const faded = (color: string) => (bankrupt ? `color-mix(in srgb, ${color} 40%, #b7ab98)` : color)
  const isMissing = game.hostLostAt !== null && id === state.hostId
  const standing = !game.roomCode || bot ? null : isMissing ? 'MISSING' : game.presence[id]
  const emote = game.emotes.find((bubble) => bubble.playerId === id)
  const isOver = state.phase === 'GAME_OVER'
  const isOnTurn = !isOver && id === activePlayerId(state)
  const ranking = getFinalRankings(state)
  const isLeading = ranking[0] === player && (isOver || netWorth(state, id) > netWorth(state, ranking[1].id))
  const seconds = TURN_SEC[state.phase]
  const statuses = statusesOf(state, id, standing)
  // Roughly what they take up, in pixels. Where that is too much, only the turns in jail keep their number.
  const breadth = statuses.reduce((sum, { label = '' }) => sum + 26 + label.length * 9, 0)
  const spare = breadth > 200 ? 'hidden' : breadth > 160 ? '@max-[14rem]:hidden' : ''
  return (
    <li
      aria-current={isOnTurn}
      style={{ '--primary': faded(primary), '--tint': faded(tileTint) } as CSSProperties}
      className={`@container absolute w-46 transition-[scale] duration-200 has-[button:is(:hover,:focus)]:z-28 aria-[current=true]:scale-104 landscape:max-[44rem]:w-40 lg:w-60 portrait:w-[calc(50%-0.75rem)] portrait:max-w-60 portrait:max-sm:aria-[current=true]:scale-102 ${corner.card}`}
    >
      <div className={`rounded-xl bg-(--primary) py-[3px] pr-[3px] pl-1.5 transition-[box-shadow] ${isOnTurn ? 'shadow-lifted' : 'shadow-card'}`}>
        <div className={`game-card p-[5px] @min-[14rem]:p-2 ${bankrupt ? 'text-ink-soft brightness-95' : ''}`}>
          <div className="flex gap-1.5 @min-[14rem]:gap-2.5">
            <Medallion token={token} isOnTurn={isOnTurn} isLeading={isLeading} isJailed={player.inJail} isOut={bankrupt} standing={standing} pingMs={id === game.myId ? game.pingMs : null} />
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-[3px]">
              <p className="flex items-center gap-1 rounded-sm border-b-2 border-(--primary) bg-(--tint) px-1.5 py-px @min-[14rem]:py-0.5">
                {/* The padding is for the marks on capitals such as Ổ, which would be cut off. */}
                <span className="-mt-1 min-w-0 flex-1 truncate pt-1 text-[15px] leading-tight font-extrabold @min-[14rem]:text-base">{name}</span>
                {id === game.myId && <span className="flex-none rounded-sm bg-ink px-1 text-xs leading-[1.4] font-bold text-paper">Bạn</span>}
                {bot && (
                  // Their names say so to anybody who has seen the lobby.
                  <span
                    title={`Máy: ${BOT_HABITS[bot].habit.toLowerCase()}`}
                    className="hidden flex-none items-center gap-0.5 rounded-sm px-1 text-xs leading-[1.4] font-bold text-ink-soft inset-ring inset-ring-ink-soft/60 @min-[14rem]:flex"
                  >
                    <Bot aria-label="Máy" size={13} strokeWidth={2.4} />
                    {BOT_HABITS[bot].trait}
                  </span>
                )}
              </p>
              {bankrupt ? (
                <p className="my-auto -rotate-4 self-center rounded-md border-2 border-brick px-1.5 py-0.5 text-center text-[13px] leading-tight font-extrabold whitespace-nowrap text-brick outline-1 outline-offset-2 outline-brick @min-[14rem]:text-[15px]">
                  Hạng {ranking.indexOf(player) + 1}
                  <span className="hidden @min-[14rem]:inline"> · </span>
                  <br className="@min-[14rem]:hidden" />
                  Phá sản
                </p>
              ) : (
                <>
                  <div
                    // From 10M on, there is one digit more to fit in.
                    className={`relative flex h-5.5 items-center gap-1 font-extrabold tabular-nums @min-[14rem]:h-8 @min-[14rem]:gap-1.5 ${cash < 10_000 ? 'text-xl @min-[14rem]:text-[1.625rem]' : 'text-[17px] @min-[14rem]:text-[1.375rem]'}`}
                  >
                    <TableIcon icon="COIN" className="size-4.5 @min-[14rem]:size-5.5" />
                    <Cash amount={cash} />
                    <MoneyInFlight cash={cash} />
                  </div>
                  <Holdings state={state} id={id} tip={corner.tip} />
                </>
              )}
            </div>
          </div>
          {statuses.length > 0 && (
            <ul className="mt-[5px] flex gap-[3px] @min-[14rem]:mt-1.5 @min-[14rem]:gap-1">
              {statuses.map((status) => (
                // Whatever is new or has become more jumps into its place. Too many for the row lie over each other like cards.
                <li
                  key={status.icon + (status.label ?? '')}
                  className={`last:flex-none motion-safe:animate-pop-in ${status.icon === 'JAIL' || (status.label && !spare) ? 'flex-none' : 'min-w-0'}`}
                >
                  <Tip text={status.text} side={corner.tip}>
                    <Badge {...status} labelClass={status.icon === 'JAIL' ? '' : spare} />
                  </Tip>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {emote && <EmoteBubble key={emote.id} emote={emote.emote} side={corner.emote} />}
      {isOnTurn && game.turnEndsAt && seconds && <TurnClock endsAt={game.turnEndsAt} stoppedAt={game.clocksStoppedAt} seconds={seconds} />}
    </li>
  )
}

/** What a player feels right now, on a slip that is held up beside their card. */
function EmoteBubble({ emote, side }: { emote: string; side: string }) {
  return (
    <span className={`pointer-events-none absolute z-10 ${side}`}>
      <span className="slip grid size-14 animate-emote place-items-center rounded-full text-3xl motion-reduce:animate-show-by @min-[14rem]:size-17 @min-[14rem]:text-4xl">
        {emote}
      </span>
    </span>
  )
}

/** The figure in its niche, with what everybody should see about its player from afar. */
function Medallion(props: {
  token: Token
  isOnTurn: boolean
  isLeading: boolean
  isJailed: boolean
  isOut: boolean
  standing: Standing | null
  /** Only known for this player's own way to the host. */
  pingMs: number | null
}) {
  const { token, isOnTurn, isLeading, isJailed, isOut, standing, pingMs } = props
  return (
    <div className={`relative h-15.5 w-10.5 flex-none @max-[11rem]:w-9 @min-[14rem]:h-20 @min-[14rem]:w-16 ${isOut ? 'grayscale' : ''}`}>
      <div className="niche grid size-full place-items-center overflow-hidden rounded-t-full rounded-b-lg">
        <TokenFigure token={token} className="col-start-1 row-start-1 w-full translate-y-[4%]" />
        {isJailed && (
          <svg viewBox="0 0 46 60" preserveAspectRatio="none" className="col-start-1 row-start-1 size-full" aria-hidden="true">
            <path d="M8 0v60M18 0v60M28 0v60M38 0v60M0 20h46M0 44h46" stroke="#2b2622" strokeWidth="3.6" />
            <path d="M8 0v60M18 0v60M28 0v60M38 0v60M0 20h46M0 44h46" stroke="#9c968b" strokeWidth="1.8" />
          </svg>
        )}
      </div>
      {isLeading && (
        <span title="Đang dẫn đầu" className="absolute -top-1.5 -left-1.5 -rotate-14">
          <TableIcon icon="CROWN" className="size-5 @min-[14rem]:size-6" />
          <span className="sr-only">Đang dẫn đầu</span>
        </span>
      )}
      {standing === 'ONLINE' && pingMs !== null ? (
        <PingBars ms={pingMs} className="absolute -top-0.5 -right-1.5 size-4.5 @min-[14rem]:size-5" />
      ) : (
        standing && (
          <span
            title={STANDING_NAMES[standing]}
            className={`absolute top-0 -right-1 size-3.5 rounded-full border-2 border-paper @min-[14rem]:size-4 ${standing === 'ONLINE' ? 'bg-leaf' : 'bg-brick'}`}
          >
            <span className="sr-only">{STANDING_NAMES[standing]}</span>
          </span>
        )
      )}
      {isOnTurn && (
        <span className="absolute -bottom-1 -left-3 rounded-sm bg-brick px-1 text-xs leading-[1.45] font-extrabold whitespace-nowrap text-paper shadow-card motion-safe:animate-pop-in @max-[11rem]:px-0.5 @min-[14rem]:left-1/2 @min-[14rem]:-translate-x-1/2 @min-[14rem]:px-1.5 @min-[14rem]:text-[13px]">
          Tới lượt
        </span>
      )}
    </div>
  )
}

/** How far the player has got: the colors that are complete, and what they own. */
function Holdings({ state, id, tip }: { state: GameState; id: string; tip: string }) {
  const { survivalMode } = state.rules
  const colors = completeColors(state, id)
  const tiles = OWNABLE_TILES.filter((i) => state.properties[i].ownerId === id)
  const houses = tiles.filter((i) => state.properties[i].level > 0).length
  // In a game that three colors do not end, there is nothing to fill up.
  const seals: (ColorGroup | undefined)[] = survivalMode ? colors : Array.from({ length: WINNING_COLORS }, (_, i) => colors[i])
  const isClose = !survivalMode && colors.length === WINNING_COLORS - 1
  const names = colors.length > 0 ? `: ${colors.map((color) => GROUP_NAMES[color]).join(', ')}` : ''
  const progress = survivalMode ? `Trọn ${colors.length} nhóm màu${names}.` : `Trọn ${colors.length}/${WINNING_COLORS} nhóm màu${names}. Đủ ${WINNING_COLORS} là thắng ngay.`
  return (
    <Tip text={`${progress} Có ${tiles.length} ô đất, ${houses} công trình.`} side={tip}>
      <span className="flex items-center gap-1.5 text-sm leading-none font-extrabold tabular-nums @max-[11rem]:gap-1 @min-[14rem]:gap-2">
        {seals.length > WINNING_COLORS ? (
          // So many only come together in that game. Two rows of dots take no more room than three seals.
          <span className="grid flex-none grid-flow-col grid-rows-2 gap-0.5">
            {seals.map((color) => (
              <span key={color} className="size-1.75 rounded-full motion-safe:animate-pop-in @min-[14rem]:size-2.25" style={{ background: GROUP_INK[color!] }} />
            ))}
          </span>
        ) : seals.length > 0 && (
          <span className="relative flex min-w-0 gap-[3px]">
            {seals.map((color, i) => (
              <span
                key={color ?? i}
                className={`grid aspect-square w-3.25 min-w-0 place-items-center rounded-[4px] border-[1.5px] @min-[14rem]:w-4.5 ${color ? 'border-ink/70 motion-safe:animate-pop-in' : 'border-dashed border-ink-soft/80'}`}
                style={{ background: color && GROUP_INK[color] }}
              >
                {color && (
                  <svg viewBox="0 0 10 10" className="size-2/3" aria-hidden="true">
                    <path d="M5 .4l1.4 3 3.2.4-2.4 2.2.6 3.3L5 7.7 2.2 9.3l.6-3.3L.4 3.8l3.2-.4z" fill="#fffaf0" />
                  </svg>
                )}
              </span>
            ))}
            {isClose && <span className="absolute -inset-1 rounded-md border-2 border-[#d9931a] motion-safe:animate-blink" />}
          </span>
        )}
        <span className="flex flex-none gap-1 @min-[14rem]:gap-1.5">
          <span className="flex items-center gap-px @min-[14rem]:gap-0.5">
            <TableIcon icon="LAND" className="size-3.25 @min-[14rem]:size-4" />
            {tiles.length}
          </span>
          <span className="flex items-center gap-px @min-[14rem]:gap-0.5">
            <TableIcon icon="HOUSE" className="size-3.25 @min-[14rem]:size-4" />
            {houses}
          </span>
        </span>
      </span>
    </Tip>
  )
}

function Badge({ icon, label, tone, labelClass }: Status & { labelClass: string }) {
  return (
    <span
      className={`relative flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-md border-[1.5px] bg-[#fffdf6] px-0.5 text-[13px] leading-none font-extrabold whitespace-nowrap tabular-nums @min-[14rem]:gap-1 @min-[14rem]:px-[3px] ${tone ? 'border-brick text-brick' : 'border-[#b08a4c]'}`}
    >
      <TableIcon icon={icon} className="size-4 @min-[14rem]:size-4.5" />
      {label && <span className={labelClass}>{label}</span>}
      {tone === 'ALARM' && <span className="absolute -inset-[3px] rounded-lg border-2 border-[#d9481c] motion-safe:animate-blink" />}
    </span>
  )
}

/** Something that explains itself when it is pointed at, tapped or reached by keyboard, next to the card it is on. */
function Tip({ text, side, children }: { text: string; side: string; children: ReactNode }) {
  return (
    // Without the tab index, Safari does not give the focus to a button that is tapped.
    <button
      type="button"
      tabIndex={0}
      aria-label={text}
      className="block cursor-help rounded-md text-left"
      onKeyDown={(event) => event.key === 'Escape' && event.currentTarget.blur()}
    >
      {children}
      <span
        className={`pointer-events-none absolute hidden w-max max-w-64 min-w-full rounded-lg border-2 border-[#a27a3a] bg-paper px-3 py-2 text-sm leading-snug font-bold shadow-card asked:block ${side}`}
      >
        {text}
      </span>
    </button>
  )
}

/** Runs out along the lower edge of the card. The browser moves it, so nothing has to render anew. */
function TurnClock({ endsAt, stoppedAt, seconds }: { endsAt: number; stoppedAt: number | null; seconds: number }) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const duration = seconds * 1000
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const running = bar.current!.animate(
      [{ scale: '1 1', backgroundColor: '#f2c14e' }, { backgroundColor: '#f2c14e', offset: 0.65 }, { scale: '0 1', backgroundColor: '#e8543a' }],
      // The clock can hold more than there is to decide with. For as long, the bar is full.
      { duration, delay: endsAt - duration - (stoppedAt ?? Date.now()), fill: 'both', easing: isCalm ? `steps(${seconds})` : 'linear' },
    )
    if (stoppedAt !== null) running.pause()
    return () => running.cancel()
  }, [endsAt, stoppedAt, seconds])
  return (
    <div aria-hidden className="absolute inset-x-1.5 -bottom-0.5 h-1.5 overflow-hidden rounded-full border border-walnut bg-walnut">
      <div ref={bar} className="h-full origin-left" />
    </div>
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
function MoneyInFlight({ cash }: { cash: number }) {
  const [seen, setSeen] = useState(cash)
  const [changes, setChanges] = useState<{ id: number; amount: number }[]>([])
  if (cash !== seen) {
    setSeen(cash)
    setChanges([...changes, { id: (changes.at(-1)?.id ?? 0) + 1, amount: cash - seen }])
  }
  return (
    <ul aria-hidden className="pointer-events-none absolute right-0 bottom-full z-10 grid justify-items-end gap-1">
      {changes.map(({ id, amount }) => (
        <li
          key={id}
          className={`die-cut animate-float-off text-2xl whitespace-nowrap motion-reduce:animate-show-by @min-[14rem]:text-[1.75rem] ${amount > 0 ? 'text-emerald' : 'text-brick'}`}
          onAnimationEnd={() => setChanges((all) => all.filter((change) => change.id !== id))}
        >
          {amount > 0 ? '+' : '-'}
          {money(Math.abs(amount))}
        </li>
      ))}
    </ul>
  )
}
