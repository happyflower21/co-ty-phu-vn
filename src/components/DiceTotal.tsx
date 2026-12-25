import { useId, type CSSProperties, type ReactNode } from 'react'
import type { DiceSet } from '../engine/types'
import { cheerOf } from './tableTalk'

// What two dice add up to, as a badge above them. The four sets go from plain paper to the seal of a king, so each
// badge has more to it than the one before. All of them are drawn around 0 0, one unit being one pixel.

const at = (turn: number, radius: number) => `${(Math.sin(turn * 2 * Math.PI) * radius).toFixed(2)} ${(-Math.cos(turn * 2 * Math.PI) * radius).toFixed(2)}`
const around = (count: number, draw: (turn: number, i: number) => string) => Array.from({ length: count }, (_, i) => draw(i / count, i)).join('')

/** Waves along the rim of a Bát Tràng plate, with a drop of glaze in each of them. */
const WAVES = `M${at(0, 45.5)}` + around(24, (turn) => `A6.6 6.6 0 0 1 ${at(turn + 1 / 24, 45.5)}`)
const DROPS = around(24, (turn) => `M${at(turn, 49.6)}h.01`)
const OCTAGON = (radius: number) => `M${around(8, (turn, i) => `${i ? 'L' : ''}${at(turn + 1 / 16, radius)}`)}z`
/** The sun of a bronze drum: long rays and short ones. */
const RAYS = around(32, (turn, i) => `M${at(turn - 0.0125, 47)}L${at(turn, i % 2 ? 54 : 59)}L${at(turn + 0.0125, 47)}z`)

const DIAMOND = 'M0-5 4.2 0 0 5-4.2 0z'
const MARKS: Partial<Record<DiceSet, string>> = {
  CERAMIC: 'M0-5.5Q.9-.9 5.5 0 .9.9 0 5.5-.9.9-5.5 0-.9-.9 0-5.5z',
  WOOD: DIAMOND,
  DRAGON: 'M0-5.6 1.6-1.9 5.6-1.6 2.6 1 3.5 4.9 0 2.8-3.5 4.9-2.6 1-5.6-1.6-1.6-1.9z',
}

interface Tier {
  /** From the middle to the edge of all that stands still. */
  reach: number
  digits: { size: number; ink: readonly string[]; edge: string; edgeWidth: number; cast: string; depth: number }
  /** How it springs up. */
  spring: CSSProperties
  chip: string
  /** How many flakes fly off when there is something to cheer, and in which two colors. */
  sparks?: { count: number; colors: readonly string[]; shape: string }
}

const TIERS: Record<DiceSet, Tier> = {
  CREAM: {
    reach: 43,
    digits: { size: 46, ink: ['#3b2314'], edge: '#fffdf6', edgeWidth: 6, cast: '#c8b598', depth: 2 },
    spring: { animationDuration: '240ms' },
    chip: 'rounded-full border border-[#c8b598] bg-paper px-2.5 text-[#3b2314] shadow-[0_2px_0_#b39d78]',
  },
  CERAMIC: {
    reach: 54,
    digits: { size: 46, ink: ['#2566b0', '#123a6b'], edge: '#ffffff', edgeWidth: 6, cast: '#9fb2c9', depth: 2 },
    spring: { animationDuration: '320ms' },
    chip: 'rounded-md border-2 border-[#2566b0] bg-[#fafbfd] px-2 text-[#1b4f8c] shadow-[inset_0_0_0_1.5px_#fafbfd,inset_0_0_0_2.5px_#9dbbdc,0_2.5px_0_#123a6b]',
  },
  WOOD: {
    reach: 49,
    digits: { size: 48, ink: ['#fce8b2', '#d9a441'], edge: '#3b1a0e', edgeWidth: 5, cast: '#260e07', depth: 2.5 },
    spring: { animationDuration: '380ms' },
    chip: 'rounded-[3px] border-[1.5px] border-[#d4a146] bg-linear-to-b from-[#5a2918] to-[#2f120a] px-2 text-[#fce8b2] shadow-[0_2.5px_0_#1d0904]',
    sparks: { count: 4, colors: ['#f0c465', '#f7dfa0'], shape: 'scale(0.6 1.7)' },
  },
  DRAGON: {
    reach: 60,
    digits: { size: 52, ink: ['#fff4bd', '#e6b441', '#b07418'], edge: '#3f130b', edgeWidth: 6, cast: '#38120b', depth: 3 },
    spring: { animationDuration: '460ms', animationTimingFunction: 'cubic-bezier(0.22, 1.9, 0.36, 1)' },
    chip: 'ribbon px-4.5 text-[#fff0b8]',
    sparks: { count: 8, colors: ['#f4ca5c', '#d5331f'], shape: 'scale(1 1.3)' },
  },
}

const GROUNDS: Record<DiceSet, (paint: (name: string) => string) => ReactNode> = {
  CREAM: () => (
    <>
      <circle r="41.5" cy="2" fill="#a98f68" />
      <circle r="41.5" fill="#fbf7ee" stroke="#c8b598" strokeWidth="1.5" />
    </>
  ),
  CERAMIC: () => (
    <>
      <circle r="52.5" cy="1.5" fill="#6d8199" />
      <circle r="52.5" fill="#fafbfd" stroke="#2566b0" strokeWidth="1.2" />
      <g className="motion-safe:animate-wheel" fill="none" stroke="#2566b0" strokeLinecap="round">
        <path d={WAVES} strokeWidth="1.4" />
        <path d={DROPS} strokeWidth="2.6" />
      </g>
      <circle r="41.5" fill="none" stroke="#2566b0" strokeWidth="2.2" />
      <circle r="38.6" fill="none" stroke="#2566b0" strokeWidth="0.9" />
    </>
  ),
  WOOD: (paint) => (
    <>
      <path d={OCTAGON(48.5)} transform="translate(0 2.5)" fill="#1d0904" />
      <path d={OCTAGON(48.5)} fill={paint('ground')} stroke="#1d0904" strokeWidth="1" />
      <path d={OCTAGON(43.6)} fill="none" stroke="#d4a146" strokeWidth="1.5" />
      {[1, 3, 5, 7].map((eighth) => (
        <g key={eighth} transform={`translate(${at(eighth / 8, 36.6)})`}>
          <circle r="2.6" fill="#8a5f1e" />
          <circle r="2" cx="-0.3" cy="-0.4" fill="#f0cd7c" />
        </g>
      ))}
    </>
  ),
  DRAGON: (paint) => (
    <>
      <path d={RAYS} className="motion-safe:animate-wheel" fill="#e8be5a" stroke="#6b4212" strokeWidth="0.9" strokeLinejoin="round" />
      <circle r="48" fill="#6b4212" />
      <circle r="46.8" fill="#e8be5a" />
      <circle r="44" fill="#6b4212" />
      <circle r="42.8" fill={paint('ground')} />
      <circle r="41" fill="none" stroke="#e8be5a" strokeWidth="0.8" />
    </>
  ),
}
const GROUND_INKS: Partial<Record<DiceSet, readonly string[]>> = { WOOD: ['#4e2214', '#2f120a'], DRAGON: ['#9e261c', '#741812'] }

export default function DiceTotal({ set, sum, isDouble }: { set: DiceSet; sum: number; isDouble: boolean }) {
  const id = useId()
  const paint = (name: string) => `url(#${id}${name})`
  const { reach, digits, spring, chip, sparks } = TIERS[set]
  const { size, ink, edge, edgeWidth, cast, depth } = digits
  const cheer = cheerOf(set, sum, isDouble)
  const mark = MARKS[set]
  // The figures of the font are 0.7 em high, and what they cast belongs to them.
  const baseline = size * 0.35 - depth / 2
  const blend = (name: string, colors: readonly string[], top: number, bottom: number) => (
    <linearGradient id={id + name} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={top} y2={bottom}>
      {colors.map((color, i) => (
        <stop key={color} offset={colors.length > 1 ? i / (colors.length - 1) : 0} stopColor={color} />
      ))}
    </linearGradient>
  )
  return (
    <span className="flex flex-col items-center [--unit:1px] tight:[--unit:0.8px]">
      <svg
        viewBox={`${-reach} ${-reach} ${2 * reach} ${2 * reach}`}
        className="overflow-visible motion-safe:animate-pop-in"
        style={{ width: `calc(${2 * reach} * var(--unit))`, ...spring }}
      >
        <defs>
          {blend('ink', ink, baseline - size * 0.7, baseline)}
          {blend('ground', GROUND_INKS[set] ?? [], -reach, reach)}
          <linearGradient id={`${id}glint`}>
            <stop offset="0" stopColor="#fffbe6" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fffbe6" />
            <stop offset="1" stopColor="#fffbe6" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`${id}digits`}>
            <text y={baseline} className="dice-digits" fontSize={size}>
              {sum}
            </text>
          </clipPath>
        </defs>
        {set === 'CERAMIC' && <circle r="52" fill="none" stroke="#4fb8a6" strokeWidth="2.5" className="opacity-0 motion-safe:animate-ripple" />}
        <g className={set === 'DRAGON' ? 'drop-shadow-[0_8px_16px_rgb(40_16_8/0.35)]' : 'drop-shadow-[0_3px_4px_rgb(47_25_8/0.32)]'}>{GROUNDS[set](paint)}</g>
        <g className="dice-digits" fontSize={size} strokeWidth={edgeWidth}>
          <text y={baseline + depth} fill={cast} stroke={cast}>
            {sum}
          </text>
          <text y={baseline} fill={paint('ink')} stroke={edge}>
            {sum}
          </text>
        </g>
        {(set === 'WOOD' || set === 'DRAGON') && (
          <g clipPath={paint('digits')}>
            {/* Waits to the left of the figures. */}
            <g className="motion-safe:animate-glint">
              <rect x="-85" y="-45" width={set === 'DRAGON' ? 30 : 22} height="90" transform="skewX(-22)" fill={paint('glint')} opacity={set === 'DRAGON' ? 1 : 0.7} />
            </g>
          </g>
        )}
        {cheer !== null &&
          sparks &&
          Array.from({ length: sparks.count }, (_, i) => {
            const turn = (i + 0.5) / sparks.count
            const [x, y] = at(turn, i % 2 ? 20 : 28).split(' ')
            return (
              <g key={i} transform={`translate(${at(turn, reach - 6)})`}>
                <path
                  d={DIAMOND}
                  transform={`rotate(${turn * 360}) ${sparks.shape}`}
                  fill={sparks.colors[i % 2]}
                  stroke="#4a2410"
                  strokeWidth="1"
                  className="opacity-0 motion-safe:animate-fly-off"
                  style={{ '--to': `${x}px ${y}px` } as CSSProperties}
                />
              </g>
            )
          })}
      </svg>
      {cheer && (
        <span
          // Room at the top for the two accents that a capital letter can have.
          className={`relative -mt-3 flex items-center gap-1.5 pt-1.5 pb-1 text-[15px] leading-tight font-extrabold tracking-wide whitespace-nowrap motion-safe:animate-spring-up tight:text-[13px] ${chip}`}
          style={{ animationDelay: '120ms' }}
        >
          {[0, 1].map((side) => mark && <Mark key={side} path={mark} className={side ? 'order-last' : ''} />)}
          {cheer}
        </span>
      )}
    </span>
  )
}

const Mark = ({ path, className }: { path: string; className: string }) => (
  <svg viewBox="-6 -6 12 12" className={`size-[0.75em] flex-none ${className}`} fill="currentColor">
    <path d={path} />
  </svg>
)
