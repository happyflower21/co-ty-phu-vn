import type { DiceSet } from '../engine/types'
import { DICE_LOOKS, DICE_SHAPES } from '../scene/print'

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
    <>
      <rect x="4" y="4" width="36" height="36" rx="7.2" fill="none" stroke="#f2f5f1" strokeWidth="1.5" strokeDasharray="1.7 1.5" />
      <path d={DICE_SHAPES.panel} transform="translate(22 22) scale(0.42)" fill="#f7f8f3" />
      <path d={DICE_SHAPES.panel} transform="translate(22 22) scale(0.385)" fill="none" stroke="#1d4790" strokeWidth="1.7" />
    </>
  ),
  WOOD: (
    <>
      <path d="M4 14q18-4 36 0M3 18.5q19-3 38 1M3 25q19 5 38 0M4 30q18 4 36-1M13 5q9 4 18 0M13 39q9-4 18 0" fill="none" stroke="#2a0a05" strokeWidth="1.2" opacity="0.6" />
      <rect x="6.6" y="6.6" width="30.8" height="30.8" fill="none" stroke="#c9973f" strokeWidth="0.7" />
      <path d="M16 4.2h12M16 39.8h12M4.2 16v12M39.8 16v12" fill="none" stroke="#ece6d6" strokeWidth="1.7" strokeDasharray="2.4 2.4" />
      {around(4).map((turn) => (
        // A corner of brass, cut like a cloud.
        <path key={turn} d="M2 13V11a9 9 0 0 1 9-9h2c0 1.9-.5 2.8-1.6 3.4c.1 1.9-.6 3.2-2.3 3.7c-.5 1.7-1.8 2.4-3.7 2.3c-.6 1.1-1.5 1.6-3.4 1.6z" transform={`rotate(${turn} 22 22)`} fill="#d3a24c" stroke="#5f3c12" strokeWidth="0.7" />
      ))}
    </>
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
      {[0, 22.5].map((shift) =>
        around(8).map((turn) => (
          <path
            key={shift + turn}
            d={shift ? 'M0-1.5C-3-3.4-2.4-6.6 0-8C2.4-6.6 3-3.4 0-1.5z' : 'M0-2C-4.6-5-3.8-9.6 0-11.8C3.8-9.6 4.6-5 0-2z'}
            transform={`translate(22 22) rotate(${turn + shift})`}
            fill={shift ? '#c9d8ec' : '#7f9fd0'}
            stroke="#1d4790"
            strokeWidth="0.7"
          />
        )),
      )}
      <circle cx="22" cy="22" r="2.8" fill="#1d4790" />
    </>
  ),
  WOOD: (
    <g transform="translate(22 22) scale(0.44)" stroke="#c9973f" strokeWidth="2.2">
      {around(5).map((turn, i) => (
        <path key={turn} d={DICE_SHAPES.petal} transform={`rotate(${turn})`} fill={['#efe8d6', '#dde6d8', '#eedcd0', '#e6e9dd', '#ecdfbf'][i]} />
      ))}
      <circle r="4" fill="#c9973f" />
    </g>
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
