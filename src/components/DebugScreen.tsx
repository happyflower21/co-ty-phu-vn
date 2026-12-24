import { useEffect, useState, type FormEvent } from 'react'
import { BOARD, OWNABLE_TILES } from '../engine/boardData'
import { cardById } from '../engine/cardsData'
import { activePlayerId, getActionError, JAIL_FINE } from '../engine/reducer'
import type { GameAction, GameState, Phase, TradeSide } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { AUCTION_MS } from '../network/hostRoom'
import { EMOTES, MAX_CHAT_LENGTH, type Move, type Presence } from '../network/protocol'
import LeaveButton from './LeaveButton'
import PresenceDot from './PresenceDot'
import TokenFigure from './TokenFigure'

// Everything here is plain text and buttons on purpose: it exists to try out the network layer,
// and the real board of the next phase takes its place.

const PHASES: Record<Phase, string> = {
  LOBBY: 'Sảnh chờ',
  ROLL: 'Chờ tung xúc xắc',
  MOVING: 'Đang di chuyển',
  ACTION: 'Chờ quyết định',
  AUCTION: 'Đấu giá',
  DEBT_RESOLUTION: 'Xoay tiền trả nợ',
  END_TURN: 'Cuối lượt',
  GAME_OVER: 'Hết ván',
}

const PRESENCE: Record<Presence, string> = {
  ONLINE: 'Online',
  OFFLINE: 'Mất kết nối',
  STAND_IN: 'Mất kết nối, máy đang chơi hộ',
}

/** 600 -> 600k, 1500 -> 1.5M */
const money = (amount: number) => (amount >= 1000 ? `${amount / 1000}M` : `${amount}k`)

const nameOf = (state: GameState, id: string | null) => state.players.find((p) => p.id === id)?.name ?? 'Ngân hàng'

const describeSide = ({ cash, tiles, jailCards }: TradeSide) =>
  [cash && money(cash), ...tiles.map((i) => BOARD[i].name), jailCards && `${jailCards} thẻ Miễn Tù`]
    .filter(Boolean)
    .join(' + ') || 'không gì cả'

function describe(move: Move): string {
  switch (move.type) {
    case 'START_GAME':
      return 'Bắt đầu ván'
    case 'ROLL_DICE':
      return 'Tung xúc xắc'
    case 'FINISH_MOVE':
      return 'Đi tới'
    case 'BUY_PROPERTY':
      return 'Mua đất'
    case 'DECLINE_BUY':
      return 'Không mua, đem đấu giá'
    case 'PLACE_BID':
      return `Trả ${money(move.amount)}`
    case 'PASS_BID':
      return 'Bỏ đấu giá'
    case 'RESOLVE_AUCTION':
      return 'Hết giờ đấu giá'
    case 'PAY_JAIL_FINE':
      return `Nộp ${money(JAIL_FINE)} ra tù`
    case 'USE_JAIL_CARD':
      return 'Dùng thẻ Miễn Tù'
    case 'DECLARE_BANKRUPTCY':
      return 'Tuyên bố phá sản'
    case 'END_TURN':
      return 'Kết thúc lượt'
    case 'BUILD_HOUSE':
      return `Xây ở ${BOARD[move.tile].name}`
    case 'SELL_HOUSE':
      return `Bán nhà ở ${BOARD[move.tile].name}`
    case 'MORTGAGE':
      return `Thế chấp ${BOARD[move.tile].name}`
    case 'UNMORTGAGE':
      return `Chuộc ${BOARD[move.tile].name}`
    case 'APPLY_FESTIVAL':
      return `Mở lễ hội ở ${BOARD[move.tile].name}`
    case 'APPLY_BLACKOUT':
      return `Cúp điện ${BOARD[move.tile].name}`
    case 'PROPOSE_TRADE':
      return 'Đề nghị trao đổi'
    case 'RESPOND_TRADE':
      return move.accept ? 'Đồng ý trao đổi' : 'Không trao đổi nữa'
  }
}

/** Everything this player may do right now. FINISH_MOVE is missing because the host plays it for everyone. */
function legalMoves(state: GameState, playerId: string): Move[] {
  const simple = [
    'ROLL_DICE',
    'BUY_PROPERTY',
    'DECLINE_BUY',
    'PASS_BID',
    'PAY_JAIL_FINE',
    'USE_JAIL_CARD',
    'END_TURN',
    'DECLARE_BANKRUPTCY',
  ] as const
  const onTile = ['APPLY_FESTIVAL', 'APPLY_BLACKOUT', 'BUILD_HOUSE', 'SELL_HOUSE', 'MORTGAGE', 'UNMORTGAGE'] as const
  const { auction, trade } = state
  const moves: Move[] = [
    ...(auction ? [50, 100, 500].map((more) => ({ type: 'PLACE_BID' as const, amount: auction.highestBid + more })) : []),
    ...(trade ? [true, false].map((accept) => ({ type: 'RESPOND_TRADE' as const, tradeId: trade.id, accept })) : []),
    ...simple.map((type) => ({ type })),
    ...onTile.flatMap((type) => OWNABLE_TILES.map((tile) => ({ type, tile }))),
  ]
  return moves.filter((move) => !getActionError(state, { ...move, playerId } as GameAction))
}

/** Short fingerprint of the whole state, to compare two screens at a glance. */
function fingerprint(state: GameState): string {
  let hash = 0x811c9dc5
  for (const char of JSON.stringify(state)) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export default function DebugScreen({ game, state }: { game: Multiplayer; state: GameState }) {
  const { myId, isHost, status, rev } = game
  const activeId = activePlayerId(state)
  const { dice, auction, trade, debts, lastCard, winnerId } = state
  const moves = legalMoves(state, myId!)
  const isOffline = status === 'OFFLINE'
  const isCutOff = !isHost && status !== 'ONLINE'

  return (
    <>
      <header className="sheet flex flex-wrap items-center justify-between gap-x-8 gap-y-4 px-7 py-6">
        <div>
          <h1 className="text-2xl font-extrabold">
            Màn hình thử nghiệm, {isOffline ? 'chơi offline' : `phòng ${game.roomCode}`}
          </h1>
          <p className="mt-1">
            Bản số <b data-testid="rev">{rev}</b>, mã đối chiếu <b data-testid="hash">{fingerprint(state)}</b>
            {game.pingMs !== null && `, độ trễ ${game.pingMs} ms`}.
            {!isOffline && ' Hai máy cùng số bản thì phải trùng mã.'}
          </p>
        </div>
        <LeaveButton game={game} />
      </header>

      <div className="mt-5 grid gap-5 lg:grid-cols-[3fr_2fr]">
        <section className="sheet px-7 py-6">
          <h2 className="text-xl font-extrabold">
            {winnerId
              ? `${nameOf(state, winnerId)} thắng cuộc!`
              : auction
                ? `Đấu giá ${BOARD[auction.tile].name}`
                : activeId === myId
                  ? 'Tới lượt bạn'
                  : `Đợi ${nameOf(state, activeId)}`}
          </h2>
          <p className="mt-1">
            Lượt {state.turn}. {PHASES[state.phase]}.
          </p>

          <div className="mt-4 flex items-center gap-3" role="img" aria-label={dice ? `Xúc xắc ${dice[0]} và ${dice[1]}` : 'Chưa tung'}>
            {(dice ?? ['', '']).map((face, i) => (
              <span
                key={i}
                className="grid size-14 place-items-center rounded-lg border-2 border-ink-soft bg-river text-3xl font-extrabold"
              >
                {face}
              </span>
            ))}
          </div>

          {auction && (
            <p className="mt-4 text-lg">
              {auction.highestBidderId
                ? `${nameOf(state, auction.highestBidderId)} đang trả ${money(auction.highestBid)}. `
                : 'Chưa ai trả giá. '}
              {game.auctionEndsAt !== null && <Countdown endsAt={game.auctionEndsAt} />}
            </p>
          )}
          {trade && (
            <p className="mt-4 text-lg">
              {nameOf(state, trade.fromId)} đưa {describeSide(trade.give)} để đổi lấy {describeSide(trade.receive)} của{' '}
              {nameOf(state, trade.toId)}.
            </p>
          )}
          {debts[0] && (
            <p className="mt-4 text-lg">
              {nameOf(state, debts[0].debtorId)} nợ {nameOf(state, debts[0].creditorId)} {money(debts[0].amount)}.
            </p>
          )}
          {lastCard && (
            <p className="mt-4">
              Thẻ {nameOf(state, lastCard.playerId)} vừa rút: {cardById(lastCard.cardId).text}
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            {moves.map((move) => (
              <button
                key={JSON.stringify(move)}
                type="button"
                className="btn"
                disabled={game.isBusy || isCutOff}
                onClick={() => game.play(move)}
              >
                {describe(move)}
              </button>
            ))}
          </div>
        </section>

        <Players game={game} state={state} activeId={activeId} />
        <Log game={game} />
        {!isOffline && <Chat game={game} isCutOff={isCutOff} />}
      </div>
    </>
  )
}

function Countdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [])
  // `now` can be older than a clock that has just been reset, hence the upper limit.
  const msLeft = Math.min(Math.max(endsAt - now, 0), AUCTION_MS)
  return (
    <>
      Còn <b data-testid="countdown">{Math.ceil(msLeft / 1000)}</b> giây.
    </>
  )
}

function Players({ game, state, activeId }: { game: Multiplayer; state: GameState; activeId: string }) {
  return (
    <section className="sheet px-7 py-6">
      <h2 className="text-xl font-extrabold">Người chơi</h2>
      <ul>
        {state.players.map(({ id, name, token, bot, cash, position, inJail, bankrupt }) => {
          const deeds = OWNABLE_TILES.filter((i) => state.properties[i].ownerId === id)
          const emote = game.emotes.find((e) => e.playerId === id)?.emote
          return (
            <li key={id} className="mt-3 flex items-center gap-3">
              <TokenFigure token={token} className="w-14 flex-none" />
              <div>
                <p className={id === activeId ? 'font-extrabold text-brick' : 'font-bold'}>
                  {name}
                  {id === game.myId && ' (bạn)'} {emote && <span className="text-2xl">{emote}</span>}
                </p>
                <p>
                  {bankrupt
                    ? 'Đã phá sản'
                    : `${money(cash)}, ${deeds.length} ô đất, đang ở ${inJail ? 'trong tù' : BOARD[position].name}`}
                </p>
                <p className="text-sm text-ink-soft">
                  {game.roomCode && !bot && <PresenceDot isOnline={game.presence[id] === 'ONLINE'} />}
                  {bot ? 'Máy' : game.roomCode && PRESENCE[game.presence[id]]}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Log({ game }: { game: Multiplayer }) {
  return (
    <section className="sheet px-7 py-6">
      <h2 className="text-xl font-extrabold">Diễn biến</h2>
      <ol className="mt-3 max-h-72 overflow-y-auto">
        {game.log.toReversed().map(({ rev, action, state }) => {
          const player = state.players.find((p) => p.id === action.playerId)!
          return (
            <li key={rev}>
              {player.name}: {describe(action)}
              {action.type === 'ROLL_DICE' && state.dice && ` ra ${state.dice.join(' + ')}`}
              {action.type === 'FINISH_MOVE' && ` ${BOARD[player.position].name}`}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Chat({ game, isCutOff }: { game: Multiplayer; isCutOff: boolean }) {
  const [text, setText] = useState('')
  const send = (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim()) return
    game.sendChat(text)
    setText('')
  }
  return (
    <section className="sheet px-7 py-6">
      <h2 className="text-xl font-extrabold">Trò chuyện</h2>
      <ul className="mt-3 max-h-48 overflow-y-auto" aria-live="polite">
        {game.chat.map(({ id, name, text: line }) => (
          <li key={id} className="break-words">
            <b>{name}:</b> {line}
          </li>
        ))}
      </ul>
      <form onSubmit={send} className="mt-3 flex gap-3">
        <input
          className="field"
          aria-label="Tin nhắn"
          placeholder="Nhắn cả phòng"
          value={text}
          maxLength={MAX_CHAT_LENGTH}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn flex-none" disabled={isCutOff}>
          Gửi
        </button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        {EMOTES.map((emote) => (
          <button
            key={emote}
            type="button"
            className="btn px-2.5 text-2xl"
            disabled={isCutOff}
            onClick={() => game.sendEmote(emote)}
          >
            {emote}
          </button>
        ))}
      </div>
    </section>
  )
}
