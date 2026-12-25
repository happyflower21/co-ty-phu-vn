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
const SCALES = Array.from({ length: 6 }, (_, row) => `M${row % 2 ? 2 : 6} ${5.6 + row * 6}${'a4 4.2 0 0 0 8 0'.repeat(4 + (row % 2))}`).join('')

/** What lies under the pips. */
const GROUNDS: Partial<Record<DiceSet, React.ReactNode>> = {
  CERAMIC: (
    <g fill="none" stroke="#1d4790">
      <rect x="4.4" y="4.4" width="35.2" height="35.2" rx="6.8" strokeWidth="1.1" />
      <rect x="6.7" y="6.7" width="30.6" height="30.6" rx="4.6" strokeWidth="1.9" strokeDasharray="2.3 1.2" opacity="0.75" />
    </g>
  ),
  WOOD: (
    <g fill="none">
      <path d="M4 12q18-5 36 0M4 17q18-3 36 1M4 26q18 6 36 0M4 32q18 4 36-1" stroke="#2f1208" strokeWidth="1.5" opacity="0.6" />
      <rect x="3.6" y="3.6" width="36.8" height="36.8" rx="7.6" stroke="#dfb055" strokeWidth="2.6" />
    </g>
  ),
  DRAGON: (
    <>
      <path d={SCALES} fill="none" stroke="#8a5f1e" strokeWidth="1" opacity="0.75" />
      {around(4).map((turn) => (
        <path key={turn} d="M2 12.6V11a9 9 0 0 1 9-9h1.6A10.6 10.6 0 0 1 2 12.6z" transform={`rotate(${turn} 22 22)`} fill="#c22a1c" stroke="#f7da8e" strokeWidth="0.9" />
      ))}
    </>
  ),
}

/** The one of each set. */
const ONES: Record<DiceSet, React.ReactNode> = {
  CREAM: (
    <>
      <circle cx="22" cy="22" r="5.6" fill="#c1301f" />
      <circle cx="22" cy="22" r="9.4" fill="none" stroke="#c1301f" strokeWidth="2.4" strokeDasharray="1 2.3" />
      <circle cx="22" cy="22" r="7.6" fill="none" stroke="#c1301f" strokeWidth="0.6" />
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
      <circle cx="22" cy="22" r="5.4" fill="#f7e7bd" stroke="#dfb055" strokeWidth="1" />
      <circle cx="22" cy="22" r="8.4" fill="none" stroke="#dfb055" strokeWidth="0.9" />
    </>
  ),
  DRAGON: (
    <>
      <circle cx="22" cy="22" r="11.6" fill="#b01f16" stroke="#f7da8e" strokeWidth="1" />
      <circle cx="22" cy="22" r="9.4" fill="none" stroke="#f7da8e" strokeWidth="2" strokeDasharray="1.3 1.2" />
      <circle cx="22" cy="22" r="7.6" fill="none" stroke="#f7da8e" strokeWidth="0.8" />
      {around(8).map((turn) => (
        <path key={turn} d="M20.8 20L22 15.2L23.2 20z" transform={`rotate(${turn} 22 22)`} fill="#f7da8e" />
      ))}
      <circle cx="22" cy="22" r="2.7" fill="#f7da8e" />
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
      <path d="M6 12c0-4 2-6 6-6h18" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
      {value === 1
        ? ONES[dice]
        : PIPS[value].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={13 + x * 9} cy={13 + y * 9} r="3.5" fill={pip} stroke={rim} strokeWidth="1.1" />
          ))}
    </svg>
  )
}
