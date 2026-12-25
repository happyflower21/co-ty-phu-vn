import { useEffect, useEffectEvent } from 'react'
import type { Token } from '../engine/types'
import type { Spotlight } from './newsTalk'
import SpotlightArt from './SpotlightArt'

const PAPER = '#fbf7ee'
/** The same as in index.css, for when it has to go faster. */
const TURN_MS = 760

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
  /** How many times as fast as usual it is turned over. */
  rate: number
  onClose: () => void
}

/**
 * What has just happened to somebody, held up for everybody at the table and turned over once.
 * Only for the eyes: the bar at the top puts the same into words. Closes by a tap or Escape.
 */
export default function EventSpotlightCard({ spotlight, token, rate, onClose }: Props) {
  const { title, ink, art, story, result, who } = spotlight
  const closeOnEscape = useEffectEvent((event: KeyboardEvent) => event.key === 'Escape' && onClose())
  useEffect(() => {
    const listen = (event: KeyboardEvent) => closeOnEscape(event)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])
  const face = 'overflow-hidden rounded-[22px] border-[6px] border-paper shadow-card backface-hidden'
  return (
    <div
      aria-hidden
      className="pointer-events-auto w-[min(21rem,calc(100vw-1.5rem))] cursor-pointer perspective-distant landscape:tight:w-[27rem]"
      onClick={onClose}
    >
      <div className="relative rotate-y-180 transform-3d motion-safe:animate-turn-over" style={{ animationDuration: `${TURN_MS / rate}ms` }}>
        <div className={`${face} absolute inset-0 grid place-items-center`} style={{ background: ink }}>
          <div className="absolute inset-2.5 rounded-[10px] border-[2.5px] border-paper" />
          <svg viewBox="0 0 320 320" className="absolute inset-0 size-full">
            <g fill="none" stroke={PAPER} strokeWidth="2.5">
              <circle cx="160" cy="160" r="140" />
              <circle cx="160" cy="160" r="117" />
              <circle cx="160" cy="160" r="70" />
            </g>
            <path d={STAR + TEETH} fill={PAPER} />
          </svg>
          <p className="relative rounded-md bg-paper px-5 py-1.5 text-[2rem] leading-tight font-extrabold text-ink">{title}</p>
        </div>
        {/* The words decide how tall the card gets. The picture has a height of its own, and nothing may leave it. */}
        <div className={`${face} flex min-h-[min(21rem,calc(100dvh-1.5rem))] rotate-y-180 flex-col bg-paper`}>
          <div
            className="relative flex h-36 shrink-0 items-center justify-center overflow-hidden border-b-3 border-brass p-3 sm:h-40 landscape:tight:h-[min(9rem,38dvh)]"
            style={{ background: ink }}
          >
            <SpotlightArt art={art} token={token} />
          </div>
          <div className="relative z-10 flex flex-1 flex-col justify-center gap-1.5 px-4 py-3.5 text-center wrap-break-word">
            <p className="text-[1.65rem] leading-snug font-extrabold text-balance">{result}</p>
            {story && <p className="leading-snug text-balance text-ink-soft">{story}</p>}
            <p className="mt-1.5 text-[15px] leading-snug font-bold text-balance">{who}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
