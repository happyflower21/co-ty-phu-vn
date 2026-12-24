import { Building2, Diamond, Dices, Lock, Square, Sun, Sunset, ZoomIn, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { BOARD, deedAt, OWNABLE_TILES } from '../engine/boardData'
import { activePlayerId } from '../engine/reducer'
import type { GameState } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { AUCTION_MS } from '../network/hostRoom'
import type { Presence } from '../network/protocol'
import Board3DCanvas from '../scene/Board3DCanvas'
import { lookOf } from '../scene/layout'
import { GROUP_INK, GROUP_NAMES, inkOf, money, SEAT_INK } from '../scene/print'
import type { Light, View } from '../scene/stage'
import { tilePicture } from '../scene/textures'
import LeaveButton from './LeaveButton'
import PresenceDot from './PresenceDot'
import PropertyActionModal from './PropertyActionModal'
import { decisionFor, lastCardText, newMonopolies, offersFor, situation, tileOffers, type Offer } from './tableTalk'
import TileDeedPopover from './TileDeedPopover'
import TokenFigure from './TokenFigure'

const VIEWS: { name: View; label: string; Icon: LucideIcon }[] = [
  { name: 'diamond', label: 'Kim cương 3D', Icon: Diamond },
  { name: 'close', label: 'Cận bàn cờ', Icon: ZoomIn },
  { name: 'flat', label: 'Nhìn thẳng 2D', Icon: Square },
]

const PRESENCE: Record<Presence, string> = {
  ONLINE: 'Online',
  OFFLINE: 'Mất kết nối',
  STAND_IN: 'Máy đang chơi hộ',
}

const BANNER_MS = 4_500

/** Clockwise from the lower left, like the way around the board. Two players sit opposite each other. */
const CORNERS = ['bottom-2 left-2', 'top-2 left-2', 'top-2 right-2', 'right-2 bottom-2']
const cornersFor = (count: number): string[] => (count === 2 ? [CORNERS[0], CORNERS[2]] : CORNERS)

/**
 * The table with its panels: players in the corners, whose turn it is at the top, what to do at the
 * bottom. On an upright phone, top and bottom panels move between the corners and the board.
 */
export default function GameScreen({ game, state }: { game: Multiplayer; state: GameState }) {
  const [view, setView] = useState<{ name: View }>({ name: 'diamond' })
  const [light, setLight] = useState<Light>('day')
  // The cities are most of the work for the graphics card, so phones start without them.
  const [hasScenery, setHasScenery] = useState(() => !matchMedia('(pointer: coarse)').matches)
  const [selectedTile, setSelectedTile] = useState<number | null>(null)
  const [portraits, setPortraits] = useState<string[]>([])
  const mySeat = state.players.findIndex((p) => p.id === game.myId)
  const corners = cornersFor(state.players.length)

  const decision = decisionFor(state, game.myId!)
  const decisionKey = decision && `${state.turn} ${state.doublesCount} ${decision.tile} ${decision.options[0].level}`
  /** The decision that has been put aside for a look at the board. */
  const [foldedKey, setFoldedKey] = useState<string | null>(null)
  const isDeciding = decision !== null && foldedKey !== decisionKey
  const pictureOf = (tile: number, level: number) =>
    deedAt(tile).kind === 'STREET' ? portraits[lookOf(tile, level)] : tilePicture(tile)

  return (
    <div className="fixed inset-0">
      <Board3DCanvas
        state={state}
        seat={mySeat}
        view={view}
        light={light}
        hasScenery={hasScenery}
        selectedTile={selectedTile}
        clearing="inset-x-3 top-20 bottom-24 lg:top-22 lg:bottom-28 portrait:top-42 portrait:bottom-60"
        onSelectTile={setSelectedTile}
        onMoveShown={game.finishMove}
        onPortraits={setPortraits}
      />

      <header className="sheet absolute top-2 left-1/2 flex w-max max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-1.5 px-4 pt-2.5 pb-3 max-sm:gap-1 max-sm:px-3 lg:gap-2 lg:px-5 portrait:top-24">
        <h1 className="mr-1 max-w-36 text-[15px] leading-tight font-bold lg:mr-3 lg:text-base">
          Lượt {state.turn}
          <span className="block truncate text-lg leading-tight font-extrabold text-brick lg:text-xl portrait:max-sm:sr-only">
            {state.players[state.currentPlayerIndex].name}
          </span>
        </h1>
        <div role="group" aria-label="Góc nhìn" className="flex gap-1.5 max-sm:gap-1">
          {VIEWS.map(({ name, label, Icon }) => (
            <button
              key={name}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={view.name === name}
              className="btn btn-switch"
              onClick={() => setView({ name })}
            >
              <Icon aria-hidden size={20} />
              <span className="whitespace-nowrap max-xl:hidden">{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          title="Cảnh nền"
          aria-label="Cảnh nền"
          aria-pressed={hasScenery}
          className="btn btn-switch"
          onClick={() => setHasScenery(!hasScenery)}
        >
          <Building2 aria-hidden size={20} />
        </button>
        <button
          type="button"
          title={light === 'day' ? 'Sáng ban ngày' : 'Nắng chiều ấm'}
          aria-label="Nắng chiều ấm"
          aria-pressed={light === 'dusk'}
          className="btn btn-switch"
          onClick={() => setLight(light === 'day' ? 'dusk' : 'day')}
        >
          {light === 'day' ? <Sun aria-hidden size={20} /> : <Sunset aria-hidden size={20} />}
        </button>
        <LeaveButton game={game} isIcon />
      </header>

      <ul aria-label="Người chơi">
        {corners.slice(0, state.players.length).map((corner, i) => (
          <PlayerCard key={corner} game={game} state={state} seat={(mySeat + i) % state.players.length} corner={corner} />
        ))}
      </ul>

      <MonopolyBanner state={state} />

      <div className="portrait:absolute portrait:inset-x-2 portrait:bottom-26 portrait:mx-auto portrait:grid portrait:max-w-xl portrait:gap-2">
        <TileCard game={game} state={state} tile={selectedTile} isHidden={isDeciding} onSelect={setSelectedTile} />
        <ActionPanel game={game} state={state} isTileOpen={selectedTile !== null} isHidden={isDeciding}>
          {decision && !isDeciding && (
            <button type="button" className="btn btn-brick" onClick={() => setFoldedKey(null)}>
              {decision.kind === 'BUY' ? 'Xem giá mua' : 'Xem giá xây'}
            </button>
          )}
        </ActionPanel>
        {isDeciding && (
          <PropertyActionModal
            key={decisionKey}
            game={game}
            decision={decision}
            pictureOf={(level) => pictureOf(decision.tile, level)}
            onFold={() => setFoldedKey(decisionKey)}
          />
        )}
      </div>
    </div>
  )
}

function PlayerCard({ game, state, seat, corner }: { game: Multiplayer; state: GameState; seat: number; corner: string }) {
  const { id, name, token, bot, cash, inJail, bankrupt } = state.players[seat]
  const deeds = OWNABLE_TILES.filter((i) => state.properties[i].ownerId === id)
  const presence = game.roomCode && !bot ? game.presence[id] : null
  const isOnTurn = state.phase !== 'GAME_OVER' && id === activePlayerId(state)
  // On an upright phone, where a taller card would cover the turn bar, icons have to do.
  const status = 'text-sm leading-tight font-bold portrait:max-sm:sr-only'
  return (
    <li
      aria-current={isOnTurn}
      style={{ borderColor: SEAT_INK[seat] }}
      className={`sheet absolute flex w-44 items-center gap-2 border-l-8 py-2.5 pr-4 pl-2 shadow-card ring-brass aria-[current=true]:ring-4 lg:w-60 lg:py-3 portrait:w-[calc(50%-0.75rem)] portrait:max-w-60 ${corner} ${bankrupt ? 'text-ink-soft grayscale' : ''}`}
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
          {bankrupt ? 'Phá sản' : money(cash)}
        </p>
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
    </li>
  )
}

/** For everybody at the table: a color has come into one hand. */
function MonopolyBanner({ state }: { state: GameState }) {
  const [seen, setSeen] = useState(state)
  const [won, setWon] = useState<ReturnType<typeof newMonopolies>>([])
  if (state !== seen) {
    setSeen(state)
    const news = newMonopolies(seen, state)
    if (news.length > 0) setWon(news)
  }
  useEffect(() => {
    if (won.length === 0) return
    const timer = setTimeout(() => setWon([]), BANNER_MS)
    return () => clearTimeout(timer)
  }, [won])
  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute inset-x-3 top-24 z-10 grid justify-items-center gap-2 lg:top-28 portrait:top-46"
    >
      {won.map(({ ownerId, group }) => (
        <div
          key={group}
          className="sheet border-l-[14px] motion-safe:animate-lay-down px-7 py-5 text-center"
          style={{ borderColor: GROUP_INK[group] }}
        >
          <p className="font-bold">{state.players.find((p) => p.id === ownerId)?.name}</p>
          <p className="text-2xl leading-tight font-extrabold text-brick lg:text-3xl">
            Độc quyền khu {GROUP_NAMES[group]} — MONOPOLY!
          </p>
          <p className="mt-1 text-lg leading-snug">(x2 tiền thuê & mở khóa Khách sạn)</p>
        </div>
      ))}
    </div>
  )
}

function ActionPanel(props: {
  game: Multiplayer
  state: GameState
  isTileOpen: boolean
  /** Only for the eyes: it still has to tell a screen reader what is going on. */
  isHidden: boolean
  children: ReactNode
}) {
  const { game, state, isTileOpen, isHidden, children } = props
  const myId = game.myId!
  const card = lastCardText(state, myId)
  return (
    <section
      className={isHidden ? 'sr-only' : 'sheet flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 px-6 pt-3.5 pb-4 landscape:absolute landscape:bottom-2 landscape:left-1/2 landscape:w-[calc(100%-23.5rem)] landscape:max-w-3xl landscape:-translate-x-1/2 landscape:lg:w-[calc(100%-32rem)] portrait:text-center'}
    >
      <div aria-live="polite" className="flex-1 basis-48 leading-snug lg:text-[17px]">
        {/* An upright phone cannot show a tile and a card at once. */}
        {card && <p className={`mb-1.5 ${isTileOpen ? 'portrait:max-sm:hidden' : ''}`}>{card}</p>}
        <p className="font-bold">{situation(state, myId)}</p>
      </div>
      {game.auctionEndsAt !== null && <Countdown endsAt={game.auctionEndsAt} />}
      {children}
      {state.phase === 'GAME_OVER' ? (
        <LeaveButton game={game} />
      ) : (
        <Offers game={game} offers={offersFor(state, myId)} />
      )}
    </section>
  )
}

/** Looks up a tile, picked on the board or from the list, and offers what can be done with it. */
function TileCard(props: {
  game: Multiplayer
  state: GameState
  tile: number | null
  /** On an upright phone, there is only room for this or for a decision. */
  isHidden: boolean
  onSelect: (tile: number | null) => void
}) {
  const { game, state, tile, isHidden, onSelect } = props
  const myId = game.myId!
  return (
    <section
      className={`landscape:absolute landscape:right-2 landscape:bottom-22 landscape:lg:bottom-32 landscape:lg:w-60 ${tile === null ? 'landscape:w-44 portrait:max-sm:sr-only' : 'landscape:w-60 landscape:max-lg:has-[table]:w-108'} ${isHidden ? 'portrait:hidden' : ''}`}
    >
      <div className="grid gap-2">
        <select
          aria-label="Xem một ô trên bàn cờ"
          className={`field font-bold shadow-card ${tile === null ? '' : 'portrait:max-sm:sr-only landscape:max-lg:sr-only'}`}
          value={tile ?? ''}
          onChange={(e) => onSelect(e.target.value === '' ? null : Number(e.target.value))}
        >
          <option value="">Chọn ô để xem</option>
          {BOARD.map(({ name }, i) => (
            <option key={i} value={i}>
              {name}
            </option>
          ))}
        </select>
        {tile !== null && (
          <TileDeedPopover state={state} myId={myId} tile={tile} onClose={() => onSelect(null)}>
            <Offers game={game} offers={tileOffers(state, myId, tile)} />
          </TileDeedPopover>
        )}
      </div>
    </section>
  )
}

function Offers({ game, offers }: { game: Multiplayer; offers: Offer[] }) {
  if (offers.length === 0) return null
  const isCutOff = !game.isHost && game.status !== 'ONLINE'
  return (
    <div className="flex flex-wrap justify-center gap-x-2 gap-y-2.5 pb-1 lg:gap-x-3">
      {offers.map(({ move, label, detail, isMain }) => (
        <button
          key={JSON.stringify(move)}
          type="button"
          className={`btn ${isMain ? 'btn-brick' : ''}`}
          disabled={game.isBusy || isCutOff}
          onClick={() => game.play(move)}
        >
          {move.type === 'ROLL_DICE' && <Dices aria-hidden size={22} />}
          <span>
            {label}
            {detail && <span className="block text-sm font-medium">{detail}</span>}
          </span>
        </button>
      ))}
    </div>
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
    <p>
      Còn <b className="text-xl tabular-nums">{Math.ceil(msLeft / 1000)}</b> giây
    </p>
  )
}
