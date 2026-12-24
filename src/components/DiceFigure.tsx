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

/** One die from above, flat. Purely visual, like the figures. */
export default function DiceFigure({ dice, value, className }: { dice: DiceSet; value: number; className?: string }) {
  const { face, pip, one } = DICE_LOOKS[dice]
  return (
    <svg viewBox="0 0 44 46" className={className} aria-hidden="true">
      <rect x="2" y="4" width="40" height="40" rx="9" fill="#2f2018" opacity="0.55" />
      <rect x="2" y="2" width="40" height="40" rx="9" fill={face} />
      {dice === 'WOOD' && (
        <path d="M4 12q18-5 36 0M4 21q18 5 36 0M4 31q18-4 36 0" fill="none" stroke="#2f170a" strokeWidth="1.6" opacity="0.55" />
      )}
      <path d="M6 12c0-4 2-6 6-6h18" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
      {PIPS[value].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={12 + x * 10} cy={12 + y * 10} r={value === 1 ? 6.4 : 3.9} fill={value === 1 ? one : pip} />
      ))}
    </svg>
  )
}
