import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import BoardCalloutOverlay from '../components/BoardCalloutOverlay'
import { loadModels } from './assetLoader'
import type { Quality } from './quality'
import { Showcase, type Exhibit } from './showcase'
import { loadFonts } from './textures'

interface Props {
  exhibit: Exhibit
  quality: Quality
  /** How often the dice on show have been thrown again. */
  throws: number
  onThrow: (dice: [number, number]) => void
  /** Stand in for the exhibit until it is ready, and where it cannot be drawn. */
  children: ReactNode
}

/** One piece in three dimensions. */
export default function ShowcaseCanvas({ exhibit, quality, throws, onThrow, children }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [showcase, setShowcase] = useState<Showcase | null>(null)
  const { kind, choice } = exhibit

  const open = useEffectEvent(() => new Showcase(hostRef.current!, quality))
  useEffect(() => {
    let isGone = false
    let made: Showcase | null = null
    const setUp = () => {
      if (isGone) return
      try {
        made = open()
        setShowcase(made)
      } catch (error) {
        console.error(error)
      }
    }
    // Without the web font, the names on the board are printed in another one.
    Promise.allSettled([loadFonts(), loadModels()]).then(setUp)
    return () => {
      isGone = true
      made?.dispose()
      setShowcase(null)
    }
  }, [])

  const show = useEffectEvent(() => {
    const dice = showcase?.show(exhibit)
    if (dice) onThrow(dice)
  })
  useEffect(() => show(), [showcase, kind, choice, throws])

  return (
    <>
      {!showcase && <div className="absolute inset-0 grid place-items-center">{children}</div>}
      <div ref={hostRef} aria-hidden className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      {showcase && <BoardCalloutOverlay callouts={showcase.callouts} />}
    </>
  )
}
