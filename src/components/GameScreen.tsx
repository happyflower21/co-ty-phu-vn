import { Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { BOARD, deedAt } from '../engine/boardData'
import type { GameEvent, GameState } from '../engine/types'
import { useDueNews, useShown } from '../hooks/useClock'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { useRemembered } from '../hooks/useRemembered'
import { useSoundtrack } from '../hooks/useSoundtrack'
import { AUCTION_MS } from '../network/hostRoom'
import { INTRO_MS, SPOTLIGHT_MS, TURN_SEC } from '../network/pace'
import Board3DCanvas from '../scene/Board3DCanvas'
import { lookOf } from '../scene/layout'
import { ARENAS, DECK_INK } from '../scene/print'
import type { Light, View } from '../scene/stage'
import { tilePicture } from '../scene/textures'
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
import SpotlightArt from './SpotlightArt'
import StartBanner from './StartBanner'
import { decisionFor, needsPanel, offersFor, situation, tileOffers, type Decision } from './tableTalk'
import TileDeedPopover from './TileDeedPopover'
import TopBar from './TopBar'
import TurnPrompt from './TurnPrompt'
import ViewMenu from './ViewMenu'

const RIBBON_MS = 1200
/** What is left of the opening for a screen that took long to lay the table. */
const SHORT_INTRO_MS = 1800

/** Clockwise from the lower left, like the way around the board. Two players sit opposite each other. */
const CORNERS = [
  { card: 'bottom-2 left-2', money: 'landscape:left-full landscape:bottom-3 landscape:ml-2 portrait:bottom-full portrait:left-2 portrait:mb-1' },
  { card: 'top-2 left-2', money: 'landscape:top-3 landscape:left-full landscape:ml-2 portrait:top-full portrait:left-2 portrait:mt-1' },
  { card: 'top-2 right-2', money: 'landscape:top-3 landscape:right-full landscape:mr-2 portrait:top-full portrait:right-2 portrait:mt-1' },
  { card: 'right-2 bottom-2', money: 'landscape:right-full landscape:bottom-3 landscape:mr-2 portrait:right-2 portrait:bottom-full portrait:mb-1' },
]
const cornersFor = (count: number) => (count === 2 ? [CORNERS[0], CORNERS[2]] : CORNERS)

const UNFOLD: Record<Decision['kind'], string> = { BUY: 'Xem giá mua', UPGRADE: 'Xem giá xây', BUYOUT: 'Xem giá mua lại' }

/** The part of the screen for the board. Upright, there is always room for a panel below it. */
const CLEARING = {
  WHOLE: 'inset-x-3 landscape:top-16 landscape:bottom-2 landscape:lg:top-18 landscape:lg:bottom-4 portrait:top-54 portrait:bottom-60',
  PANEL: 'inset-x-3 landscape:top-16 landscape:bottom-26 landscape:lg:top-18 landscape:lg:bottom-32 portrait:top-54 portrait:bottom-60',
  // Just the tile that it is about, above the sheet that asks.
  DECISION: 'inset-x-3 landscape:top-16 landscape:bottom-2 landscape:lg:top-18 landscape:lg:bottom-4 portrait:top-42 portrait:bottom-[33.5rem]',
}
/** What an open deed leaves of it for a button. The board itself stays where it is. */
const BESIDE_DEED =
  'landscape:top-16 landscape:right-3 landscape:bottom-2 landscape:left-[28rem] landscape:lg:left-3 portrait:inset-x-3 portrait:top-54 portrait:bottom-[33rem]'

const isPurchase = (event: GameEvent): event is GameEvent & { kind: 'BUY' | 'BUYOUT' } =>
  event.kind === 'BUY' || event.kind === 'BUYOUT'

/**
 * The table with everything around it: players in the corners, the latest news at the top, whose
 * turn it is in the middle. What needs more room than a button comes up at the bottom or beside
 * the tile that it is about.
 */
export default function GameScreen({ game, state }: { game: Multiplayer; state: GameState }) {
  const myId = game.myId!
  const mySeat = state.players.findIndex((p) => p.id === myId)

  const [view, setView] = useState<{ name: View }>({ name: 'diamond' })
  const [light, setLight] = useState<Light>('day')
  // The cities are most of the work for the graphics card, so phones start without them.
  const [hasScenery, setHasScenery] = useState(() => !matchMedia('(pointer: coarse)').matches)
  const [camera, setCamera] = useRemembered('camera', ['AUTO', 'STILL'])
  const [sound, setSound] = useRemembered('sound', ['ON', 'OFF'])
  const [arena] = useRemembered('arena', ARENAS)
  useSoundtrack(game.news, state, myId, sound === 'ON')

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
    due.findLast(({ event }) => isPurchase(event) && event.playerId !== myId),
    RIBBON_MS,
  )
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

  const isShowing = isIntro || spotlit !== null || due.length < game.news.length

  const decision = decisionFor(state, myId)
  const decisionKey = decision && `${state.turn} ${state.doublesCount} ${decision.tile} ${decision.options[0].level}`
  /** The decision that has been put aside for a look at the board. */
  const [foldedKey, setFoldedKey] = useState<string | null>(null)
  const isDeciding = !isShowing && decision !== null && foldedKey !== decisionKey
  const hasPanel = !isShowing && needsPanel(state, myId)
  const pictureOf = (tile: number, level: number) =>
    deedAt(tile).kind === 'STREET' ? portraits[lookOf(tile, level)] : tilePicture(tile)

  const isOver = state.phase === 'GAME_OVER'
  const [isResultFolded, setIsResultFolded] = useState(false)
  const folded = isOver
    ? isResultFolded && { label: 'Xem kết quả', onOpen: () => setIsResultFolded(false) }
    : decision && !isDeciding && { label: UNFOLD[decision.kind], onOpen: () => setFoldedKey(null) }

  const hasAutoCamera = camera === 'AUTO'
  const clearing = CLEARING[isDeciding && hasAutoCamera ? 'DECISION' : hasPanel ? 'PANEL' : 'WHOLE']

  return (
    <div className="fixed inset-0 overflow-hidden">
      <h1 className="sr-only">Cờ Tỷ Phú Việt Nam</h1>
      <Board3DCanvas
        state={state}
        seat={mySeat}
        view={view}
        hasAutoCamera={hasAutoCamera}
        arena={arena}
        light={light}
        hasScenery={hasScenery}
        selectedTile={selectedTile}
        clearing={clearing}
        onSelectTile={setSelectedTile}
        onMoveShown={game.finishMove}
        onPortraits={setPortraits}
        onReady={() => setCurtain('OPENING')}
      />

      <TopBar game={game} state={state} due={due}>
        <ViewMenu
          view={view.name}
          onView={(name) => setView({ name })}
          switches={[
            {
              label: 'Camera bám quân',
              hint: 'Ở góc nhìn Kim cương 3D',
              isOn: hasAutoCamera,
              onFlip: (isOn) => setCamera(isOn ? 'AUTO' : 'STILL'),
            },
            { label: 'Cảnh nền', isOn: hasScenery, onFlip: setHasScenery },
            { label: 'Nắng chiều ấm', isOn: light === 'dusk', onFlip: (isOn) => setLight(isOn ? 'dusk' : 'day') },
          ]}
        />
        <button
          type="button"
          title="Âm thanh"
          aria-label="Âm thanh"
          aria-pressed={sound === 'ON'}
          className="btn btn-switch"
          onClick={() => setSound(sound === 'ON' ? 'OFF' : 'ON')}
        >
          {sound === 'ON' ? <Volume2 aria-hidden size={20} /> : <VolumeX aria-hidden size={20} />}
        </button>
        <LeaveButton game={game} isIcon />
      </TopBar>

      <ul aria-label="Người chơi">
        {cornersFor(state.players.length)
          .slice(0, state.players.length)
          .map((corner, i) => (
            <PlayerCard key={corner.card} game={game} state={state} seat={(mySeat + i) % state.players.length} corner={corner} />
          ))}
      </ul>

      <p aria-live="polite" className="sr-only">
        {!isShowing && situation(state, myId)}
      </p>

      <div className={`pointer-events-none absolute z-10 grid place-items-center text-center ${selectedTile === null ? clearing : BESIDE_DEED}`}>
        {!isShowing && !isDeciding && !hasPanel && (!isOver || folded) && (
          <TurnPrompt
            key={`${state.turn} ${state.phase}`}
            game={game}
            state={state}
            folded={folded || null}
            isCrowded={selectedTile !== null}
          />
        )}
      </div>

      <div className="portrait:absolute portrait:inset-x-2 portrait:bottom-28 portrait:mx-auto portrait:grid portrait:max-w-xl portrait:gap-2">
        <TileCard game={game} state={state} tile={selectedTile} isHidden={isDeciding} onSelect={setSelectedTile} />
        {hasPanel && <ActionPanel game={game} state={state} />}
      </div>
      {isDeciding && (
        <PropertyActionModal
          key={decisionKey}
          game={game}
          decision={decision}
          pictureOf={(level) => pictureOf(decision.tile, level)}
          onFold={() => setFoldedKey(decisionKey)}
        />
      )}

      {bought && !spotlight && isPurchase(bought.event) && (
        <PurchaseRibbon key={bought.id} state={state} event={bought.event} />
      )}
      {spotlight && (
        <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center">
          <EventSpotlightCard
            key={spotlit.id}
            spotlight={spotlight}
            token={state.players.find((p) => p.id === spotlit.event.playerId)!.token}
            onClose={closeSpotlight}
          />
        </div>
      )}
      {isOver && !isShowing && !isResultFolded && (
        <GameOverPanel game={game} state={state} onFold={() => setIsResultFolded(true)} />
      )}
      {isIntro && isCurtainUp && <StartBanner state={state} myId={myId} onSkip={endIntro} />}
      {curtain !== 'GONE' && <Curtain isOpening={isCurtainUp} onOpen={() => setCurtain('GONE')} />}
    </div>
  )
}

/** At the bottom: bids, debts and offers, and what to do when a card asks for a tile. */
function ActionPanel({ game, state }: { game: Multiplayer; state: GameState }) {
  const { phase, choice, trade } = state
  const myId = game.myId!
  const isAuction = phase === 'AUCTION'
  return (
    <section className="sheet z-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 px-6 pt-3.5 pb-4 motion-safe:animate-lay-down landscape:max-lg:gap-x-4 landscape:absolute landscape:bottom-2 landscape:left-1/2 landscape:w-[calc(100%-23.5rem)] landscape:max-w-3xl landscape:-translate-x-1/2 landscape:lg:w-[calc(100%-32rem)] portrait:text-center">
      {(choice === 'FESTIVAL' || choice === 'BLACKOUT') && (
        <div className="h-18 w-28 flex-none rounded-lg p-1.5 landscape:max-lg:h-13 landscape:max-lg:w-20" style={{ background: DECK_INK.CHANCE }}>
          <SpotlightArt art={choice} token="ROBOT" />
        </div>
      )}
      <p className="flex-1 basis-40 leading-snug font-bold lg:text-[17px]">{situation(state, myId)}</p>
      {!trade && (
        <p>
          Còn{' '}
          <Countdown
            endsAt={isAuction ? game.auctionEndsAt : game.turnEndsAt}
            max={isAuction ? AUCTION_MS / 1000 : TURN_SEC[phase]}
            className="text-xl font-extrabold text-brick"
          />{' '}
          giây
        </p>
      )}
      <OfferButtons game={game} offers={offersFor(state, myId)} />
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
      className={`landscape:absolute landscape:bottom-26 landscape:left-2 landscape:w-60 landscape:lg:bottom-34 landscape:max-lg:has-[table]:w-108 ${isHidden ? 'portrait:hidden' : ''}`}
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
