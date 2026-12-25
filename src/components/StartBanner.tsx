import type { GameState } from '../engine/types'
import { TOKEN_INK } from '../scene/print'
import TokenFigure from './TokenFigure'

/** Across the whole table when the curtain opens: who plays, and in which order. */
export default function StartBanner({ state, myId, onSkip }: { state: GameState; myId: string; onSkip: () => void }) {
  const { players, currentPlayerIndex } = state
  const order = players.map((_, i) => (currentPlayerIndex + i) % players.length)
  return (
    <section
      aria-labelledby="start"
      className="absolute inset-x-0 top-1/2 z-30 grid -translate-y-1/2 justify-items-center gap-3 border-y-4 border-brass bg-paper px-3 pt-5 pb-6 shadow-card motion-safe:animate-unroll landscape:max-lg:gap-1.5 landscape:max-lg:py-3"
    >
      <h2 id="start" className="text-center text-3xl leading-tight font-extrabold text-brick lg:text-4xl">
        Trận đấu bắt đầu!
      </h2>
      <ol aria-label="Thứ tự lượt đi" className="flex w-full max-w-3xl justify-center gap-2 sm:gap-6">
        {order.map((seat, i) => (
          <li key={seat} className="grid min-w-0 flex-1 basis-0 justify-items-center text-center sm:max-w-40">
            <TokenFigure token={players[seat].token} className="w-16 lg:w-24" />
            <span
              className="mt-1 grid size-8 place-items-center rounded-full border-4 bg-[#fffdf8] font-extrabold"
              style={{ borderColor: TOKEN_INK[players[seat].token].primary }}
            >
              {i + 1}
            </span>
            <span className="mt-1 w-full truncate leading-tight font-bold">
              {players[seat].name}
              {players[seat].id === myId && ' (bạn)'}
            </span>
          </li>
        ))}
      </ol>
      <button type="button" className="btn mt-1" onClick={onSkip}>
        Bấm để bỏ qua
      </button>
    </section>
  )
}
