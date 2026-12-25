import { BOARD } from '../engine/boardData'
import type { GameEvent, GameState } from '../engine/types'
import TokenFigure from './TokenFigure'

/** Somebody else has bought a tile: pulled across the table once, without getting in the way. */
export default function PurchaseRibbon(props: { state: GameState; event: GameEvent & { kind: 'BUY' | 'BUYOUT' }; showMs: number }) {
  const { state, event, showMs } = props
  const { token } = state.players.find((p) => p.id === event.playerId)!
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-[27%] z-10 animate-pull-by bg-walnut/75 text-paper motion-reduce:animate-show-by portrait:top-[29%]"
      style={{ animationDuration: `${showMs}ms` }}
    >
      <p className="mx-auto flex w-max max-w-full items-center gap-3 px-4 text-xl font-extrabold lg:text-2xl">
        <TokenFigure token={token} className="w-12 flex-none lg:w-14" />
        {event.kind === 'BUY' ? 'Đã mua' : 'Đã mua lại'} {BOARD[event.tile].name}
      </p>
    </div>
  )
}
