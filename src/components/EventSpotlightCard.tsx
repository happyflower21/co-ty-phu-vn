import { useEffect, useEffectEvent } from 'react'
import type { Token } from '../engine/types'
import type { Spotlight } from './newsTalk'
import SpotlightArt from './SpotlightArt'

const PAPER = '#fbf7ee'

/** As on the bronze drums of Đông Sơn: a star, and a band of teeth around it. */
const ring = (count: number, inner: number, outer: number, width: number) =>
  Array.from({ length: count }, (_, i) => {
    const at = (radius: number, shift: number) => {
      const angle = ((i + shift) / count) * Math.PI * 2
      return `${(160 + Math.sin(angle) * radius).toFixed(1)} ${(160 - Math.cos(angle) * radius).toFixed(1)}`
    }
    return `M${at(inner, -width)}L${at(outer, 0)}L${at(inner, width)}z`
  }).join('')
const STAR = ring(12, 22, 62, 0.34)
const TEETH = ring(44, 122, 134, 0.4)

interface Props {
  spotlight: Spotlight
  token: Token
  onClose: () => void
}

/**
 * What has just happened to somebody, held up for everybody at the table and turned over once.
 * Only for the eyes: the bar at the top puts the same into words. Closes by a tap or Escape.
 */
export default function EventSpotlightCard({ spotlight, token, onClose }: Props) {
  const { title, ink, art, story, result, who } = spotlight
  const closeOnEscape = useEffectEvent((event: KeyboardEvent) => event.key === 'Escape' && onClose())
  useEffect(() => {
    const listen = (event: KeyboardEvent) => closeOnEscape(event)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])
  const face = 'absolute inset-0 overflow-hidden rounded-[22px] border-[6px] border-paper shadow-card backface-hidden'
  return (
    <div
      aria-hidden
      className="pointer-events-auto size-[min(21rem,calc(100dvh-1.5rem),calc(100vw-1.5rem))] cursor-pointer perspective-distant"
      onClick={onClose}
    >
      <div className="relative size-full rotate-y-180 transform-3d motion-safe:animate-turn-over">
        <div className={`${face} grid place-items-center`} style={{ background: ink }}>
          <svg viewBox="0 0 320 320" className="absolute inset-0 size-full">
            <rect x="12" y="12" width="296" height="296" rx="10" fill="none" stroke={PAPER} strokeWidth="2.5" />
            <g fill="none" stroke={PAPER} strokeWidth="2.5">
              <circle cx="160" cy="160" r="140" />
              <circle cx="160" cy="160" r="117" />
              <circle cx="160" cy="160" r="70" />
            </g>
            <path d={STAR + TEETH} fill={PAPER} />
          </svg>
          <p className="relative rounded-md bg-paper px-5 py-1.5 text-[2rem] leading-tight font-extrabold text-ink">{title}</p>
        </div>
        <div className={`${face} grid rotate-y-180 grid-rows-[2fr_1fr] bg-paper text-center`}>
          <div className="flex min-h-0 flex-col items-center justify-center gap-2 px-4 pt-4 pb-3 text-paper" style={{ background: ink }}>
            <div className="min-h-0 w-full flex-1">
              <SpotlightArt art={art} token={token} />
            </div>
            {story && <p className="text-[15px] leading-tight font-bold text-balance">{story}</p>}
          </div>
          <div className="grid content-center gap-0.5 px-4">
            <p className="text-[1.65rem] leading-tight font-extrabold text-balance">{result}</p>
            <p className="text-[15px] leading-tight text-balance">{who}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
