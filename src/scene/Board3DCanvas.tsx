import { useEffect, useEffectEvent, useRef, useState } from 'react'
import BoardCalloutOverlay from '../components/BoardCalloutOverlay'
import type { GameState } from '../engine/types'
import { loadModels } from './assetLoader'
import { walkKey, walkOf } from './layout'
import type { Arena, Picks } from './print'
import { QUALITY_LOOKS, type Quality } from './quality'
import { Stage, type Light, type View } from './stage'
import { loadFonts } from './textures'

interface Props {
  state: GameState
  /** How many times as fast as usual the last move is shown. */
  rate: number
  /** Null while there is no match. */
  matchStartedAt: number | null
  /** Null unless the host has stopped the clock. */
  clocksStoppedAt: number | null
  /** Whose color the pictures for the panels are taken in. */
  seat: number
  /** Every new object moves the camera there, even back to the view it was already told to show. */
  view: { name: View }
  /** Whether the camera follows the figures by itself while the whole board is shown. */
  hasAutoCamera: boolean
  /** The table to play on. Stays the same for as long as the board is on the screen. */
  arena: Arena
  light: Light
  hasScenery: boolean
  quality: Quality
  selectedTile: number | null
  /** The tiles to choose from, or null. Only they stay in the light. */
  picks: Picks | null
  /** Nothing can be sold or pawned at the moment. */
  isBlocked: boolean
  /** Somebody has clicked on the price above this tile. */
  onDeal: (tile: number) => void
  /** Position classes for the part of the screen that no panel covers: the board has to fit in there. */
  clearing: string
  /** Null for a click next to the tiles. */
  onSelectTile: (tile: number | null) => void
  /** Once per walk, after the time that it takes to show all of it. */
  onMoveShown: () => void
  /** Pictures of the buildings, by `lookOf`, as soon as there are any. */
  onPortraits: (pictures: string[]) => void
  /** Once, when there is something to see: the board, or why there is none. */
  onReady: () => void
}

/** The three-dimensional table. Fills the whole window, even around a notch; only the clearing keeps to its ancestor. */
export default function Board3DCanvas(props: Props) {
  const { state, rate, matchStartedAt, clocksStoppedAt, view, hasAutoCamera, arena, light, hasScenery, quality, selectedTile, picks, clearing } = props
  const { matchDurationSec } = state.rules
  const hostRef = useRef<HTMLDivElement>(null)
  const clearingRef = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<Stage | null>(null)
  const [isBroken, setIsBroken] = useState(false)

  const selectTile = useEffectEvent(props.onSelectTile)
  const setTable = useEffectEvent(
    () => new Stage(hostRef.current!, clearingRef.current!, state, arena, quality, (tile) => selectTile(tile)),
  )
  const handOver = useEffectEvent((made: Stage) => props.onPortraits(made.takePortraits(props.seat)))
  const reportWalk = useEffectEvent(props.onMoveShown)
  const reportReady = useEffectEvent(props.onReady)

  useEffect(() => {
    let isGone = false
    let made: Stage | null = null
    const setUp = async () => {
      if (isGone) return
      try {
        made = setTable()
        await made.ready
        if (isGone) return
        handOver(made)
        setStage(made)
      } catch (error) {
        console.error(error)
        setIsBroken(true)
      }
    }
    // Without the web font, the names are printed in another one.
    Promise.allSettled([loadFonts(), loadModels()]).then(setUp)
    return () => {
      isGone = true
      made?.dispose()
      setStage(null)
    }
  }, [])

  useEffect(() => stage?.setQuality(quality), [stage, quality])
  useEffect(() => stage?.setScenery(hasScenery && QUALITY_LOOKS[quality].hasScenery), [stage, hasScenery, quality])
  useEffect(() => stage?.setLight(light), [stage, light])
  useEffect(() => stage?.setAutoCamera(hasAutoCamera), [stage, hasAutoCamera])
  useEffect(() => stage?.setClock(matchStartedAt, matchDurationSec, clocksStoppedAt), [stage, matchStartedAt, matchDurationSec, clocksStoppedAt])
  // Not with every new rate: it belongs to the state that it comes with.
  const sync = useEffectEvent(() => stage?.sync(state, rate))
  useEffect(() => sync(), [stage, state])
  useEffect(() => stage?.pick(picks), [stage, state, picks])
  useEffect(() => stage?.look(view.name), [stage, view])
  useEffect(() => stage?.select(selectedTile), [stage, selectedTile])

  // By the clock rather than by the last frame drawn, because a hidden tab does not draw any. The
  // game also has to go on where the board cannot be shown at all.
  const walk = walkKey(state)
  const walkMs = (walkOf(state)?.totalMs ?? 0) / rate
  const isShown = stage !== null || isBroken
  useEffect(() => {
    if (isShown) reportReady()
  }, [isShown])
  useEffect(() => {
    if (!isShown || walk === null) return
    const timer = setTimeout(() => reportWalk(), walkMs)
    return () => clearTimeout(timer)
  }, [isShown, walk, walkMs])

  return (
    <>
      <div className="fixed inset-0">
        <div ref={hostRef} role="img" aria-label="Bàn cờ" className="absolute inset-0" />
        {stage && (
          <BoardCalloutOverlay
            callouts={stage.callouts}
            isBlocked={props.isBlocked}
            onDeal={props.onDeal}
            onPoint={(tile) => stage.point(tile)}
          />
        )}
      </div>
      <div ref={clearingRef} className={`pointer-events-none absolute grid place-items-center text-center ${clearing}`}>
        {isBroken && (
          <p className="sheet max-w-md px-7 py-6 text-lg">
            Trình duyệt này không vẽ được bàn cờ 3D. Bạn bật tăng tốc phần cứng trong phần cài đặt, hoặc mở bằng trình duyệt
            khác nhé.
          </p>
        )}
      </div>
    </>
  )
}
