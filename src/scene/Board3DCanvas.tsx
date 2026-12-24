import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { GameState } from '../engine/types'
import { walkKey, walkOf } from './layout'
import { Stage, type Light, type View } from './stage'
import { loadFonts } from './textures'

interface Props {
  state: GameState
  /** Whose color the pictures for the panels are taken in. */
  seat: number
  /** Every new object moves the camera there, even back to the view it was already told to show. */
  view: { name: View }
  light: Light
  hasScenery: boolean
  selectedTile: number | null
  /** Position classes for the part of the screen that no panel covers: the board has to fit in there. */
  clearing: string
  /** Null for a click next to the tiles. */
  onSelectTile: (tile: number | null) => void
  /** Once per walk, after the time that it takes to show all of it. */
  onMoveShown: () => void
  /** Pictures of the buildings, by `lookOf`, as soon as there are any. */
  onPortraits: (pictures: string[]) => void
}

/** The three-dimensional table. Fills its nearest positioned ancestor. */
export default function Board3DCanvas(props: Props) {
  const { state, view, light, hasScenery, selectedTile, clearing } = props
  const hostRef = useRef<HTMLDivElement>(null)
  const clearingRef = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<Stage | null>(null)
  const [isBroken, setIsBroken] = useState(false)

  const latestState = useEffectEvent(() => state)
  const handOver = useEffectEvent((made: Stage) => props.onPortraits(made.takePortraits(props.seat)))
  const selectTile = useEffectEvent(props.onSelectTile)
  const reportWalk = useEffectEvent(props.onMoveShown)

  useEffect(() => {
    let isGone = false
    let made: Stage | null = null
    const setUp = async () => {
      if (isGone) return
      try {
        made = new Stage(hostRef.current!, clearingRef.current!, latestState(), (tile) => selectTile(tile))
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
    loadFonts().then(setUp, setUp)
    return () => {
      isGone = true
      made?.dispose()
      setStage(null)
    }
  }, [])

  useEffect(() => stage?.setScenery(hasScenery), [stage, hasScenery])
  useEffect(() => stage?.setLight(light), [stage, light])
  useEffect(() => stage?.sync(state), [stage, state])
  useEffect(() => stage?.look(view.name), [stage, view])
  useEffect(() => stage?.select(selectedTile), [stage, selectedTile])

  // By the clock rather than by the last frame drawn, because a hidden tab does not draw any. The
  // game also has to go on where the board cannot be shown at all.
  const walk = walkKey(state)
  const walkMs = walkOf(state)?.totalMs
  const isShown = stage !== null || isBroken
  useEffect(() => {
    if (!isShown || walk === null) return
    const timer = setTimeout(() => reportWalk(), walkMs)
    return () => clearTimeout(timer)
  }, [isShown, walk, walkMs])

  return (
    <>
      <div ref={hostRef} role="img" aria-label="Bàn cờ" className="absolute inset-0" />
      <div ref={clearingRef} className={`pointer-events-none absolute grid place-items-center text-center ${clearing}`}>
        {isBroken ? (
          <p className="sheet max-w-md px-7 py-6 text-lg">
            Trình duyệt này không vẽ được bàn cờ 3D. Bạn bật tăng tốc phần cứng trong phần cài đặt, hoặc mở bằng trình duyệt
            khác nhé.
          </p>
        ) : (
          stage === null && <p className="text-lg font-bold">Đang bày bàn cờ…</p>
        )}
      </div>
    </>
  )
}
