import type { DiceSet } from '../engine/types'
import { DICE_LOOKS } from '../scene/print'

/** Where the pips are on a field of three by three. */
const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
}

/** Angles in degrees of `count` things around the middle. */
const around = (count: number) => Array.from({ length: count }, (_, i) => (i * 360) / count)
/** What lies under the pips. */
const GROUNDS: Record<DiceSet, React.ReactNode> = {
  CREAM: <path d="M8 3q8 19 0 38M17 3q8 19 0 38M26 3q8 19 0 38M36 3q-8 19 0 38M27 3q-8 19 0 38M18 3q-8 19 0 38" fill="none" stroke="#b0864a" strokeWidth="0.7" opacity="0.3" />,
  CERAMIC: (
    <g fill="none" stroke="#1d4790">
      <path d="M8 17l7 1 3 7-6 8M15 18l6-9M18 25l10-2 7 5M28 23l2-11 6-2M18 25l3 11M28 23l1 13" stroke="#687062" strokeWidth="0.5" opacity="0.6" />
      <rect x="4.4" y="4.4" width="35.2" height="35.2" rx="6.8" strokeWidth="1.1" />
      <rect x="6.7" y="6.7" width="30.6" height="30.6" rx="4.6" strokeWidth="1.9" strokeDasharray="2.3 1.2" opacity="0.75" />
    </g>
  ),
  WOOD: (
    <g fill="none">
      <path d="M2 9q20-3 40 0M2 13q20-6 40 0M2 18q20-3 40 1M2 25q20 6 40 0M2 30q20 5 40-1M2 36q20 3 40 0" stroke="#280c05" strokeWidth="1.3" opacity="0.65" />
      <rect x="4.6" y="4.6" width="34.8" height="34.8" rx="6.8" stroke="#c79a4c" strokeWidth="0.9" />
    </g>
  ),
  DRAGON: <rect x="4" y="4" width="36" height="36" rx="7.2" fill="none" stroke="#a97a3a" strokeWidth="1.3" />,
}

/** The one of each set. */
const ONES: Record<DiceSet, React.ReactNode> = {
  CREAM: (
    <>
      <circle cx="22" cy="22" r="5.6" fill="#a8301f" />
      <circle cx="22" cy="22" r="9.4" fill="none" stroke="#a8301f" strokeWidth="2.4" strokeDasharray="1 2.3" />
      <circle cx="22" cy="22" r="7.6" fill="none" stroke="#a8301f" strokeWidth="0.6" />
    </>
  ),
  CERAMIC: (
    <>
      {around(8).map((turn) => (
        <path key={turn} d="M22 20c-3-2.6-2.6-6.6 0-8.2c2.6 1.6 3 5.6 0 8.2z" transform={`rotate(${turn} 22 22)`} fill="#9db8dc" stroke="#1d4790" strokeWidth="0.8" />
      ))}
      <circle cx="22" cy="22" r="3.1" fill="#1d4790" />
    </>
  ),
  WOOD: (
    <>
      <circle cx="22" cy="22" r="5.4" fill="#ecdcb4" stroke="#c79a4c" strokeWidth="1" />
      <circle cx="22" cy="22" r="8.4" fill="none" stroke="#c79a4c" strokeWidth="0.9" />
    </>
  ),
  DRAGON: (
    <>
      <circle cx="22" cy="22" r="11.6" fill="#5a0f09" stroke="#d8a94e" strokeWidth="1" />
      <circle cx="22" cy="22" r="9.4" fill="none" stroke="#d8a94e" strokeWidth="2" strokeDasharray="1.3 1.2" />
      <circle cx="22" cy="22" r="7.6" fill="none" stroke="#d8a94e" strokeWidth="0.8" />
      {around(8).map((turn) => (
        <path key={turn} d="M20.8 20L22 15.2L23.2 20z" transform={`rotate(${turn} 22 22)`} fill="#d8a94e" />
      ))}
      <circle cx="22" cy="22" r="2.7" fill="#d8a94e" />
    </>
  ),
}

/** One die from above, flat. Purely visual, like the figures. */
export default function DiceFigure({ dice, value, className }: { dice: DiceSet; value: number; className?: string }) {
  const { face, pip, rim } = DICE_LOOKS[dice]
  return (
    <svg viewBox="0 0 44 46" className={className} aria-hidden="true">
      <rect x="2" y="4" width="40" height="40" rx="9" fill="#2f2018" opacity="0.55" />
      <rect x="2" y="2" width="40" height="40" rx="9" fill={face} />
      {GROUNDS[dice]}
      <path d="M6 12c0-4 2-6 6-6h18" fill="none" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.18" />
      {value === 1
        ? ONES[dice]
        : PIPS[value].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={13 + x * 9} cy={13 + y * 9} r="3.5" fill={pip} stroke={rim} strokeWidth="1.1" />
          ))}
    </svg>
  )
}
