import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Showcase, type Exhibit } from './showcase'
import { loadFonts } from './textures'

/** One piece in three dimensions. `children` stand in for it until it is ready, and where it cannot be drawn. */
export default function ShowcaseCanvas({ exhibit, children }: { exhibit: Exhibit; children: ReactNode }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [showcase, setShowcase] = useState<Showcase | null>(null)
  const { kind, choice } = exhibit

  useEffect(() => {
    let isGone = false
    let made: Showcase | null = null
    const setUp = () => {
      if (isGone) return
      try {
        made = new Showcase(hostRef.current!)
        setShowcase(made)
      } catch (error) {
        console.error(error)
      }
    }
    // Without the web font, the names on the board are printed in another one.
    loadFonts().then(setUp, setUp)
    return () => {
      isGone = true
      made?.dispose()
      setShowcase(null)
    }
  }, [])

  useEffect(() => showcase?.show({ kind, choice } as Exhibit), [showcase, kind, choice])

  return (
    <>
      {!showcase && <div className="absolute inset-0 grid place-items-center">{children}</div>}
      <div ref={hostRef} aria-hidden className="absolute inset-0 cursor-grab active:cursor-grabbing" />
    </>
  )
}
