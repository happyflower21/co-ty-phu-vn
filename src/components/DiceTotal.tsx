import type { DiceSet } from '../engine/types'

// What two dice add up to, above them: a figure, and at most one plain thing that it is written on. The dice
// themselves are what there is to look at.

const LOOKS: Record<DiceSet, { frame?: string; figure: string; double: string }> = {
  /** Ink, underlined once. */
  CREAM: {
    figure:
      'dice-digits paper-edge pb-2 text-[#3b2314] after:absolute after:inset-x-1 after:bottom-0.5 after:h-0.5 after:bg-[#3b2314] after:shadow-[0_0_0_2px_var(--color-paper)]',
    double: 'paper-edge mt-1.5 text-[#3b2314] [-webkit-text-stroke-width:7px]',
  },
  /** Cobalt between two strokes of the brush on either side. */
  CERAMIC: {
    figure:
      'dice-digits paper-edge mx-8 text-[#1d4f96] before:absolute before:top-1/2 before:right-full before:mr-2 before:h-1.75 before:w-6 before:-translate-y-1/2 before:border-y-[1.5px] before:border-[#1d4f96] before:bg-paper before:shadow-[0_0_0_2px_var(--color-paper)] after:absolute after:top-1/2 after:left-full after:ml-2 after:h-1.75 after:w-6 after:-translate-y-1/2 after:border-y-[1.5px] after:border-[#1d4f96] after:bg-paper after:shadow-[0_0_0_2px_var(--color-paper)]',
    double: 'paper-edge mt-1.5 text-[#1d4f96] [-webkit-text-stroke-width:7px]',
  },
  /** Cut into a slip of rosewood, and painted. */
  WOOD: {
    frame:
      'rounded-md bg-[repeating-linear-gradient(176deg,#6d3820_0_5px,#5d2e19_5px_6px,#71402a_6px_11px,#65341d_11px_13px)] px-3.5 pt-1.5 pb-1.5 text-[#f3dfaf] shadow-[inset_0_1px_0_#96603f,0_2px_0_#2c1009,0_3px_4px_rgb(47_25_8/0.35)] text-shadow-[0_-2px_0_#210a04,0_-1px_0_#210a04,0_1px_0_#a56c49]',
    figure: 'dice-digits',
    double: 'mt-1 text-shadow-[0_-1px_0_#210a04,0_1px_0_#a56c49]',
  },
  /** Gilded, on a seal of vermilion. */
  DRAGON: {
    figure:
      'dice-digits grid size-19 place-items-center rounded-full border-2 border-[#b98a45] bg-[#8e2117] text-[#ecc974] shadow-[0_2px_0_#3f0f09,0_4px_5px_rgb(47_25_8/0.35)] text-shadow-[0_2px_0_#430f09] tight:size-15.5',
    double: 'mt-1.5 rounded-xs bg-[#8e2117] px-2 pt-1.25 pb-0.75 text-[#f3dca4] shadow-[0_1.5px_0_#3f0f09]',
  },
}

export default function DiceTotal({ set, sum, isDouble }: { set: DiceSet; sum: number; isDouble: boolean }) {
  const { frame = '', figure, double } = LOOKS[set]
  return (
    <span className={`flex flex-col items-center motion-safe:animate-slide-up ${frame}`}>
      <span className={`relative text-5xl leading-none tight:text-4xl ${figure}`}>{sum}</span>
      {isDouble && <span className={`text-sm leading-tight font-extrabold tracking-wide whitespace-nowrap tight:text-[13px] ${double}`}>ĐỔ ĐÔI</span>}
    </span>
  )
}
