import { LocateFixed } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { playSound } from '../audio/soundEngine'
import { BOARD, deedAt } from '../engine/boardData'
import { playersInGame, tradeSidesOf } from '../engine/reducer'
import type { GameEvent, GameState } from '../engine/types'
import { useDueNews, useShown } from '../hooks/useClock'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { useRemembered } from '../hooks/useRemembered'
import type { Graphics } from '../hooks/useQuality'
import type { SoundSettings } from '../hooks/useSound'
import { useSoundtrack } from '../hooks/useSoundtrack'
import { AUCTION_MS } from '../network/hostRoom'
import { DEAL_MS, INTRO_MS, SKIPPING_RATE, SPOTLIGHT_MS, TURN_SEC, type BotRate } from '../network/pace'
import Board3DCanvas from '../scene/Board3DCanvas'
import { lookOf } from '../scene/layout'
import { ARENAS, DECK_INK, money } from '../scene/print'
import { QUALITY_LOOKS } from '../scene/quality'
import type { Light, View } from '../scene/stage'
import { tilePicture } from '../scene/textures'
import ChatDock from './ChatDock'
import Countdown from './Countdown'
import Curtain from './Curtain'
import EventSpotlightCard from './EventSpotlightCard'
import GameOverPanel from './GameOverPanel'
import LeaveButton from './LeaveButton'
import { spotlightOf } from './newsTalk'
import OfferButtons from './OfferButtons'
import PlayerCard from './PlayerCard'
import PropertyActionModal from './PropertyActionModal'
import PurchaseRibbon from './PurchaseRibbon'
import SettingsMenu from './SettingsMenu'
import SpotlightArt from './SpotlightArt'
import StartBanner from './StartBanner'
import { decisionFor, needsPanel, offersFor, picksFor, situation, tileOffers, type Decision } from './tableTalk'
import TileDeedPopover from './TileDeedPopover'
import TopBar from './TopBar'
import { DealSealed, TradeDraft, TradeOfferPanel } from './TradePanels'
import { canPropose, isDraftOpen, NOTHING, tilesInPlay, type Draft } from './tradeTalk'
import TurnPrompt from './TurnPrompt'

const RIBBON_MS = 1200
/** What is left of the opening for a screen that took long to lay the table. */
const SHORT_INTRO_MS = 1800

/** Clockwise from the lower left, like the way around the board. Two players sit opposite each other. */
// `emote`: over the figure on the card where all around it is taken, and next to the card on a large screen.
const CORNERS = [
  { card: 'bottom-2 left-2 origin-bottom-left', tip: 'bottom-full left-0 mb-2', emote: 'top-1 left-0 landscape:lg:-top-3 landscape:lg:left-full landscape:lg:ml-1' },
  { card: 'top-2 left-2 origin-top-left', tip: 'top-full left-0 mt-2', emote: 'top-1 left-0 landscape:lg:top-full landscape:lg:left-3 landscape:lg:mt-1' },
  { card: 'top-2 right-2 origin-top-right', tip: 'top-full right-0 mt-2', emote: 'top-1 left-0 landscape:lg:top-full landscape:lg:left-3 landscape:lg:mt-1' },
  { card: 'right-2 bottom-2 origin-bottom-right', tip: 'right-0 bottom-full mb-2', emote: 'top-1 left-0 landscape:lg:-top-3 landscape:lg:right-full landscape:lg:left-auto landscape:lg:mr-1' },
]
const cornersFor = (count: number) => (count === 2 ? [CORNERS[0], CORNERS[2]] : CORNERS)

const UNFOLD: Record<Decision['kind'], string> = { BUY: 'Xem giá mua', UPGRADE: 'Xem giá xây', BUYOUT: 'Xem giá mua lại' }

/** The part of the screen for the board. Upright, there is always room for a panel below it. */
const CLEARING = {
  WHOLE: 'inset-x-3 landscape:top-16 landscape:bottom-2 landscape:lg:top-18 landscape:lg:bottom-4 portrait:top-45 portrait:bottom-47 portrait:min-[472px]:top-56 portrait:min-[472px]:bottom-60',
  // The prices on the far tiles need some room below the buttons at the top.
  PICK: 'inset-x-3 landscape:top-18 landscape:bottom-18 landscape:lg:top-24 landscape:lg:bottom-24 portrait:top-62 portrait:bottom-50 portrait:min-[472px]:top-71 portrait:min-[472px]:bottom-60',
  PICK_PANEL: 'inset-x-3 landscape:top-18 landscape:bottom-26 landscape:lg:top-24 landscape:lg:bottom-32 portrait:top-62 portrait:bottom-66 portrait:min-[472px]:top-71 portrait:min-[472px]:bottom-76 low:bottom-32',
  PANEL: 'inset-x-3 landscape:top-16 landscape:bottom-26 landscape:lg:top-18 landscape:lg:bottom-32 portrait:top-45 portrait:bottom-80 portrait:min-[472px]:top-56 portrait:min-[472px]:bottom-90 low:bottom-60',
  // The contract lies to the right of the board. On anything smaller, it lies on top of it.
  DRAFT: 'inset-x-3 landscape:top-16 landscape:bottom-2 landscape:lg:top-18 landscape:lg:right-130 landscape:lg:bottom-4 portrait:top-45 portrait:bottom-47 portrait:min-[472px]:top-56 portrait:min-[472px]:bottom-60',
  // Just the tile that it is about, above the sheet that asks. On a low screen, the sheet leaves no room for that.
  DECISION:
    'inset-x-3 landscape:top-16 landscape:bottom-2 landscape:lg:top-18 landscape:lg:bottom-4 portrait:top-42 portrait:bottom-[33.5rem] low:top-45 low:bottom-47',
}

/** While the dashboard picks tiles from the board, a click goes to it instead of to the deed. */
export interface TilePicker {
  tile: number
  onPick: (tile: number) => void
}

const isPurchase = (event: GameEvent): event is GameEvent & { kind: 'BUY' | 'BUYOUT' } =>
  event.kind === 'BUY' || event.kind === 'BUYOUT'

/**
 * The table with everything around it: players in the corners, the latest news at the top, whose
 * turn it is in the middle. What needs more room than a button comes up at the bottom or beside
 * the tile that it is about.
 */
interface Props {
  game: Multiplayer
  state: GameState
  sound: SoundSettings
  graphics: Graphics
  picker: TilePicker | null
}

export default function GameScreen({ game, state, sound, graphics, picker }: Props) {
  const myId = game.myId!
  const mySeat = state.players.findIndex((p) => p.id === myId)

  const [view, setView] = useState<{ name: View }>({ name: 'diamond' })
  const [light, setLight] = useState<Light>('day')
  // The cities are most of the work for the graphics card, so phones start without them.
  const [hasScenery, setHasScenery] = useState(() => !matchMedia('(pointer: coarse)').matches)
  const [camera, setCamera] = useRemembered('camera', ['AUTO', 'STILL'])
  const [arena] = useRemembered('arena', ARENAS)
  const isOffline = game.status === 'OFFLINE'
  const [speed, setSpeed] = useRemembered('bot-speed', ['1', '2', '3'])
  const [botMoves, setBotMoves] = useRemembered('bot-moves', ['SHOWN', 'SKIPPED'])
  const { setBotRate } = game
  useEffect(() => setBotRate(botMoves === 'SKIPPED' ? SKIPPING_RATE : (Number(speed) as BotRate)), [setBotRate, botMoves, speed])
  useSoundtrack(game.news, state, myId, game.rate)

  const [curtain, setCurtain] = useState<'CLOSED' | 'OPENING' | 'GONE'>('CLOSED')
  const [portraits, setPortraits] = useState<string[]>([])
  const [selectedTile, setSelectedTile] = useState<number | null>(null)

  // News are shown one after the other. Only then is it time for what they lead to.
  const due = useDueNews(game.news)
  const [spotlit, closeSpotlight] = useShown(
    due.findLast((item) => item.isSpotlight),
    SPOTLIGHT_MS,
  )
  const [bought] = useShown(
    due.findLast(({ event, rate }) => isPurchase(event) && event.playerId !== myId && rate < SKIPPING_RATE),
    RIBBON_MS,
  )
  const [deal] = useShown(due.findLast(({ event, rate }) => event.kind === 'TRADE' && rate < SKIPPING_RATE), DEAL_MS)
  const cause = spotlit && due[due.indexOf(spotlit) - 1]
  const spotlight =
    spotlit && spotlightOf(spotlit.event, cause?.showAt === spotlit.showAt ? cause.event : undefined, state, myId)

  const start = game.news.find(({ event }) => event.kind === 'START')
  const [isIntroOver, setIsIntroOver] = useState(false)
  const endIntro = useCallback(() => setIsIntroOver(true), [])
  const introEndsAt = start && start.showAt + INTRO_MS
  const isIntro = start !== undefined && !isIntroOver
  const isCurtainUp = curtain !== 'CLOSED'
  useEffect(() => {
    if (!isCurtainUp || introEndsAt === undefined) return
    const timer = setTimeout(endIntro, Math.max(introEndsAt - Date.now(), SHORT_INTRO_MS))
    return () => clearTimeout(timer)
  }, [isCurtainUp, introEndsAt, endIntro])

  const isOpening = isIntro && isCurtainUp
  useEffect(() => {
    if (isOpening) playSound('OPENING')
  }, [isOpening])

  const isBehind = due.length < game.news.length
  const isShowing = isIntro || spotlit !== null || isBehind
  // The cards in the corners do not tell what the dice are going to show, nor what a card does before it has been read.
  const [told, setTold] = useState(state)
  if (told !== state && !isBehind && !spotlit) setTold(state)

  const decision = decisionFor(state, myId)
  const decisionKey = decision && `${state.turn} ${state.doublesCount} ${decision.tile} ${decision.options[0].level}`
  /** The decision that has been put aside for a look at the board. */
  const [foldedKey, setFoldedKey] = useState<string | null>(null)
  const isDeciding = !isShowing && decision !== null && foldedKey !== decisionKey
  const { trade } = state
  const [draft, setDraft] = useState<Draft | null>(null)
  const isDrafting = !isShowing && draft !== null && isDraftOpen(state, myId, draft)
  const startDraft = () => {
    const [{ id }] = playersInGame(state).filter((p) => p.id !== myId)
    setDraft({ toId: id, terms: { give: NOTHING, receive: NOTHING }, counterTo: null, turn: state.turn })
  }
  const hasPanel = !isShowing && !isDrafting && needsPanel(state, myId)
  /** For how long somebody who wants to sell or pawn picks from the board: until they are done, or the game goes on. */
  const raisingKey = `${state.turn} ${state.phase} ${state.doublesCount}`
  const [raisedAt, setRaisedAt] = useState<string | null>(null)
  const isRaising = raisedAt === raisingKey && !isDeciding
  const dealt = isDrafting ? draft.terms : trade
  const picks = useMemo(
    () => (isShowing ? null : dealt ? tilesInPlay(dealt) : picksFor(state, myId, isRaising)),
    [state, myId, isRaising, isShowing, dealt],
  )
  const canRaise = useMemo(() => picksFor(state, myId, true) !== null, [state, myId])
  const pictureOf = (tile: number, level: number) =>
    deedAt(tile).kind === 'STREET' ? portraits[lookOf(tile, level)] : tilePicture(tile)

  const isOver = state.phase === 'GAME_OVER'
  const isResultDue = isOver && !isShowing
  useEffect(() => {
    if (isResultDue) playSound('FANFARE')
  }, [isResultDue])
  const [isResultFolded, setIsResultFolded] = useState(false)
  const folded = isOver
    ? isResultFolded && { label: 'Xem kết quả', onOpen: () => setIsResultFolded(false) }
    : decision && !isDeciding && { label: UNFOLD[decision.kind], onOpen: () => setFoldedKey(null) }

  const hasAutoCamera = camera === 'AUTO'
  /** Whether there is a deed or a panel, which on a low screen lie over the lower two cards. */
  const isCovered = selectedTile !== null || hasPanel
  const clearing = CLEARING[isDrafting ? 'DRAFT' : isDeciding && hasAutoCamera ? 'DECISION' : picks ? (hasPanel ? 'PICK_PANEL' : 'PICK') : hasPanel ? 'PANEL' : 'WHOLE']

  return (
    <div className="fixed safe-inset">
      <h1 className="sr-only">Cờ Tỷ Phú Việt Nam</h1>
      <Board3DCanvas
        state={state}
        rate={game.rate}
        matchStartedAt={game.matchStartedAt}
        clocksStoppedAt={game.clocksStoppedAt}
        seat={mySeat}
        view={view}
        hasAutoCamera={hasAutoCamera}
        arena={arena}
        light={light}
        hasScenery={hasScenery}
        quality={graphics.quality}
        selectedTile={picker ? picker.tile : selectedTile}
        picks={picks}
        clearing={clearing}
        isBlocked={game.isBlocked}
        onDeal={(tile) => {
          // A price tag that is fading away can still be touched.
          const pick = picks?.get(tile)
          if (pick) game.play({ type: pick.isSale ? 'SELL_HOUSE' : 'MORTGAGE', tile })
        }}
        onSelectTile={(tile) => (picker ? tile !== null && picker.onPick(tile) : setSelectedTile(tile))}
        onMoveShown={game.finishMove}
        onPortraits={setPortraits}
        onReady={() => setCurtain('OPENING')}
      />

      <TopBar game={game} state={state} due={due}>
        <SettingsMenu
          sound={sound}
          graphics={graphics}
          table={{
            view: view.name,
            onView: (name) => setView({ name }),
            speed: isOffline ? { value: speed, isOff: botMoves === 'SKIPPED', onPick: setSpeed } : undefined,
            switches: [
              ...(isOffline
                ? [
                    {
                      label: 'Bỏ qua hoạt ảnh lượt bot',
                      hint: 'Bot đi xong ngay, xem lại ở lịch sử',
                      isOn: botMoves === 'SKIPPED',
                      onFlip: (isOn: boolean) => setBotMoves(isOn ? 'SKIPPED' : 'SHOWN'),
                    },
                  ]
                : []),
              {
                label: 'Camera bám quân',
                hint: 'Ở góc nhìn Kim cương 3D',
                isOn: hasAutoCamera,
                onFlip: (isOn) => setCamera(isOn ? 'AUTO' : 'STILL'),
              },
              QUALITY_LOOKS[graphics.quality].hasScenery
                ? { label: 'Cảnh nền', isOn: hasScenery, onFlip: setHasScenery }
                : { label: 'Cảnh nền', hint: 'Mức Êm máy không vẽ cảnh nền', isOn: false, isOff: true, onFlip: setHasScenery },
              { label: 'Nắng chiều ấm', isOn: light === 'dusk', onFlip: (isOn) => setLight(isOn ? 'dusk' : 'day') },
            ],
          }}
        />
        <LeaveButton game={game} isIcon />
      </TopBar>

      <div className="absolute z-25 flex gap-1.5 landscape:top-1/2 landscape:left-2 landscape:-translate-y-1/2 landscape:flex-col portrait:top-46 portrait:left-2 portrait:min-[472px]:top-55">
        <button
          type="button"
          title={view.name === 'flat' ? 'Nhìn nghiêng 3D' : 'Nhìn thẳng 2D'}
          aria-label={view.name === 'flat' ? 'Nhìn nghiêng 3D' : 'Nhìn thẳng 2D'}
          className="btn btn-switch px-0 font-extrabold"
          onClick={() => setView({ name: view.name === 'flat' ? 'diamond' : 'flat' })}
        >
          {view.name === 'flat' ? '3D' : '2D'}
        </button>
        <button type="button" title="Đưa bàn cờ về giữa" aria-label="Đưa bàn cờ về giữa" className="btn btn-switch" onClick={() => setView({ name: view.name })}>
          <LocateFixed aria-hidden size={20} />
        </button>
      </div>
      {game.roomCode && (
        <ChatDock
          game={game}
          state={state}
          place="absolute z-25 landscape:top-1/2 landscape:right-2 landscape:-translate-y-1/2 portrait:top-46 portrait:left-25 portrait:min-[472px]:top-55"
        />
      )}

      {/* On a low screen, a panel or a deed lies over the lower two cards, and no corner of them should stick out. */}
      <ul aria-label="Người chơi" className={isCovered ? 'low:*:first:opacity-0 low:*:nth-4:opacity-0' : ''}>
        {cornersFor(state.players.length)
          .slice(0, state.players.length)
          .map((corner, i) => (
            <PlayerCard key={corner.card} game={game} state={told} seat={(mySeat + i) % state.players.length} corner={corner} />
          ))}
      </ul>

      <p aria-live="polite" className="sr-only">
        {!isShowing && situation(state, myId)}
      </p>

      {/* Upright, one above the other: the next step, the deed, the panel. */}
      <div
        className={`portrait:absolute portrait:inset-x-2 portrait:bottom-33 portrait:z-26 portrait:mx-auto portrait:grid portrait:max-w-xl portrait:gap-2 low:gap-px portrait:min-[472px]:bottom-42 ${isCovered ? 'low:bottom-2' : ''}`}
      >
        <div
          className={`pointer-events-none absolute z-10 grid place-items-center text-center landscape:top-16 landscape:right-3 landscape:bottom-2 landscape:lg:top-18 landscape:lg:bottom-4 portrait:inset-x-0 portrait:bottom-full ${selectedTile === null ? 'landscape:left-3' : 'landscape:left-[min(29rem,calc(100%-14.25rem))] landscape:lg:left-3 portrait:pb-2'}`}
        >
          {!isShowing && !isDeciding && !isDrafting && !hasPanel && (!isOver || folded) && (
            <TurnPrompt
              key={`${state.turn} ${state.phase}`}
              game={game}
              state={state}
              folded={folded || null}
              raising={
                canRaise
                  ? {
                      isOn: isRaising,
                      onFlip: () => {
                        setRaisedAt(isRaising ? null : raisingKey)
                        // Back to what the money is for, if there is anything to decide.
                        if (isRaising) setFoldedKey(null)
                      },
                    }
                  : null
              }
              onTrade={canPropose(state, myId) ? startDraft : null}
              isCrowded={selectedTile !== null}
            />
          )}
        </div>
        <TileCard game={game} state={state} tile={selectedTile} isHidden={isDeciding} onSelect={setSelectedTile} />
        {hasPanel &&
          (trade ? (
            <TradeOfferPanel
              key={trade.id}
              game={game}
              state={state}
              trade={trade}
              onCounter={() =>
                setDraft({
                  toId: trade.fromId === myId ? trade.toId : trade.fromId,
                  terms: tradeSidesOf(trade, myId),
                  counterTo: trade.id,
                  turn: state.turn,
                })
              }
            />
          ) : (
            <ActionPanel game={game} state={state} isCrowded={selectedTile !== null} />
          ))}
      </div>
      {isDeciding && (
        <PropertyActionModal
          key={decisionKey}
          game={game}
          state={state}
          decision={decision}
          pictureOf={(level) => pictureOf(decision.tile, level)}
          onFold={() => setFoldedKey(decisionKey)}
          onRaise={
            canRaise
              ? () => {
                  setFoldedKey(decisionKey)
                  setRaisedAt(raisingKey)
                }
              : null
          }
        />
      )}

      {isDrafting && <TradeDraft game={game} state={state} draft={draft} onChange={setDraft} />}
      {deal && !spotlight && deal.event.kind === 'TRADE' && (
        <DealSealed key={deal.id} state={state} event={deal.event} myId={myId} showMs={DEAL_MS / deal.rate} />
      )}
      {bought && !spotlight && isPurchase(bought.event) && (
        <PurchaseRibbon key={bought.id} state={state} event={bought.event} showMs={RIBBON_MS / bought.rate} />
      )}
      {spotlight && (
        <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center">
          <EventSpotlightCard
            key={spotlit.id}
            spotlight={spotlight}
            token={state.players.find((p) => p.id === spotlit.event.playerId)!.token}
            rate={spotlit.rate}
            onClose={closeSpotlight}
          />
        </div>
      )}
      {isResultDue && !isResultFolded && (
        <GameOverPanel game={game} state={state} onFold={() => setIsResultFolded(true)} />
      )}
      {isOpening && <StartBanner state={state} myId={myId} onSkip={endIntro} />}
      {curtain !== 'GONE' && <Curtain isOpening={isCurtainUp} onOpen={() => setCurtain('GONE')} />}
    </div>
  )
}

/** At the bottom: bids and debts, and what to do when a card asks for a tile. */
function ActionPanel({ game, state, isCrowded }: { game: Multiplayer; state: GameState; isCrowded: boolean }) {
  const { phase, choice, debts, players } = state
  const myId = game.myId!
  const { cash } = players.find((p) => p.id === myId)!
  const isAuction = phase === 'AUCTION'
  // On a low screen, an open deed leaves no room for more than what cannot wait: the clock and the buttons.
  const spare = isCrowded ? 'low:hidden' : ''
  return (
    <section className="sheet z-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 px-6 pt-3.5 pb-4 motion-safe:animate-lay-down tight:gap-x-4 tight:px-4 landscape:absolute landscape:z-27 landscape:bottom-2 landscape:left-1/2 landscape:w-[calc(100%-24.5rem)] landscape:max-[44rem]:w-[calc(100%-21.5rem)] landscape:max-w-3xl landscape:-translate-x-1/2 landscape:lg:w-[calc(100%-32rem)] portrait:text-center">
      {(choice === 'FESTIVAL' || choice === 'BLACKOUT') && (
        <div
          className={`h-18 w-28 flex-none rounded-lg p-1.5 tight:hidden ${spare}`}
          style={{ background: DECK_INK.CHANCE }}
        >
          <SpotlightArt art={choice} token="ROBOT" />
        </div>
      )}
      <p className={`flex-1 basis-40 leading-snug font-bold lg:text-[17px] ${spare}`}>{situation(state, myId)}</p>
      {/* The panel may cover the card that says so. */}
      {isAuction && (
        <p className="hidden low:block">
          Bạn có <b className="text-xl font-extrabold">{money(cash)}</b>
        </p>
      )}
      {isCrowded && phase === 'DEBT_RESOLUTION' && (
        <p className="hidden low:block">
          Còn thiếu <b className="text-xl font-extrabold text-brick">{money(debts[0].amount - cash)}</b>
        </p>
      )}
      <Countdown
        endsAt={isAuction ? game.auctionEndsAt : game.turnEndsAt}
        stoppedAt={game.clocksStoppedAt}
        max={isAuction ? AUCTION_MS / 1000 : TURN_SEC[phase]}
        after="s"
        className="rounded-full border-2 border-brick px-3 py-0.5 text-lg font-extrabold text-brick"
      />
      <div className="empty:hidden">
        <OfferButtons game={game} offers={offersFor(state, myId)} />
      </div>
    </section>
  )
}

/** Looks up a tile, picked on the board or by keyboard from a list, and offers what can be done with it. */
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
      className={`landscape:absolute landscape:left-2 landscape:z-26 landscape:w-60 landscape:max-lg:top-2 landscape:max-lg:has-[table]:w-[min(28rem,calc(100%-14.75rem))] landscape:lg:bottom-42 ${isHidden ? 'portrait:hidden' : ''}`}
    >
      <select
        aria-label="Xem một ô trên bàn cờ"
        className="field mb-2 font-bold shadow-card not-focus:sr-only"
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
          <OfferButtons game={game} offers={tileOffers(state, myId, tile)} />
        </TileDeedPopover>
      )}
    </section>
  )
}
