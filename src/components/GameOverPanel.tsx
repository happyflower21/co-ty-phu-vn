import { completeColors, getFinalRankings, netWorth, WINNING_COLORS } from '../engine/reducer'
import type { GameState } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { money } from '../scene/print'
import { situation } from './tableTalk'
import TokenFigure from './TokenFigure'

const PLACES = ['Nhất', 'Nhì', 'Ba', 'Tư']
/** Gold, silver, bronze, and wood. */
const MEDALS = ['#e2ae3c', '#c3c5c0', '#c98a55', '#b89a76']

/** Who has won and why, in which place everybody else has ended up, and what they have got together. */
export default function GameOverPanel({ game, state, onFold }: { game: Multiplayer; state: GameState; onFold: () => void }) {
  const winner = state.players.find((p) => p.id === state.winnerId)!
  return (
    <section
      role="dialog"
      aria-labelledby="result"
      className="sheet absolute top-1/2 left-1/2 z-26 grid max-h-[calc(100dvh-1rem)] w-[min(34rem,calc(100%-1rem))] -translate-1/2 justify-items-center gap-3 overflow-y-auto px-6 pt-5 pb-7 motion-safe:animate-lay-down sm:px-9 landscape:max-lg:w-[42rem] landscape:max-lg:grid-cols-[9rem_1fr] landscape:max-lg:gap-x-6 landscape:max-lg:gap-y-2 landscape:max-lg:pt-4 landscape:max-lg:pb-5"
    >
      <TokenFigure token={winner.token} className="w-28 landscape:max-lg:row-span-2 landscape:max-lg:w-full landscape:max-lg:self-center" />
      <h2 id="result" className="text-center text-2xl leading-tight font-extrabold text-balance text-brick lg:text-3xl landscape:max-lg:text-xl">
        {situation(state, game.myId!)}
      </h2>
      <table className="w-full">
        <thead className="text-left text-sm">
          <tr>
            <th className="pb-1 pr-2 font-bold">Hạng</th>
            <th className="pb-1 font-bold">Người chơi</th>
            <th className="pb-1 text-right font-bold">Nhóm màu</th>
            <th className="pb-1 text-right font-bold">Tổng tài sản</th>
          </tr>
        </thead>
        <tbody>
          {getFinalRankings(state).map(({ id, name, token, bankrupt, eliminatedAtTurn }, i) => (
            <tr key={id} className={`border-t border-print ${id === winner.id ? 'font-extrabold' : ''}`}>
              <td className="pr-2">
                <span
                  className="grid h-9 w-13 place-items-center rounded-md border-2 border-ink/70 text-[15px] font-extrabold landscape:max-lg:h-8"
                  style={{ background: MEDALS[i] }}
                >
                  {PLACES[i]}
                </span>
              </td>
              <th scope="row" className="flex items-center gap-2 py-1 text-left font-[inherit] landscape:max-lg:py-0.5">
                <TokenFigure token={token} className={`w-9 landscape:max-lg:w-7 ${bankrupt ? 'grayscale' : ''}`} />
                <span className="min-w-0 break-words">
                  {name}
                  {id === game.myId && ' (bạn)'}
                </span>
              </th>
              <td className="text-right tabular-nums">
                {completeColors(state, id).length}
                {!state.rules.survivalMode && `/${WINNING_COLORS}`}
              </td>
              <td className="text-right leading-tight tabular-nums">
                {bankrupt ? `Phá sản ở lượt ${eliminatedAtTurn}` : money(netWorth(state, id))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex flex-wrap justify-center gap-3 landscape:max-lg:col-span-2 landscape:max-lg:mt-0">
        <button type="button" className="btn" onClick={onFold}>
          Xem bàn cờ
        </button>
        <button type="button" className="btn btn-brick" onClick={game.leaveRoom}>
          Về sảnh chính
        </button>
      </div>
    </section>
  )
}
