import { Trophy } from 'lucide-react'
import { completeColors, netWorth, ranking, WINNING_COLORS } from '../engine/reducer'
import type { GameState } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { money } from '../scene/print'
import { situation } from './tableTalk'
import TokenFigure from './TokenFigure'

/** Who has won and why, and what everybody has got together. */
export default function GameOverPanel({ game, state, onFold }: { game: Multiplayer; state: GameState; onFold: () => void }) {
  const winner = state.players.find((p) => p.id === state.winnerId)!
  return (
    <section
      role="dialog"
      aria-labelledby="result"
      className="sheet absolute top-1/2 left-1/2 z-20 grid max-h-[calc(100dvh-1rem)] w-[min(34rem,calc(100%-1rem))] -translate-1/2 justify-items-center gap-3 overflow-y-auto px-6 pt-5 pb-7 motion-safe:animate-lay-down sm:px-9 landscape:max-lg:w-[42rem] landscape:max-lg:grid-cols-[9rem_1fr] landscape:max-lg:gap-x-6 landscape:max-lg:gap-y-2 landscape:max-lg:pt-4 landscape:max-lg:pb-5"
    >
      <TokenFigure token={winner.token} className="w-28 landscape:max-lg:row-span-2 landscape:max-lg:w-full landscape:max-lg:self-center" />
      <h2 id="result" className="text-center text-2xl leading-tight font-extrabold text-balance text-brick lg:text-3xl">
        {situation(state, game.myId!)}
      </h2>
      <table className="w-full">
        <thead className="text-left text-sm">
          <tr>
            <th className="pb-1 font-bold">Người chơi</th>
            <th className="pb-1 text-right font-bold">Nhóm màu</th>
            <th className="pb-1 text-right font-bold">Tổng tài sản</th>
          </tr>
        </thead>
        <tbody>
          {ranking(state).map(({ id, name, token, bankrupt }) => (
            <tr key={id} className={`border-t border-print ${id === winner.id ? 'font-extrabold' : ''}`}>
              <th scope="row" className="flex items-center gap-2 py-0.5 text-left font-[inherit]">
                <TokenFigure token={token} className={`w-9 ${bankrupt ? 'grayscale' : ''}`} />
                <span className="min-w-0 break-words">
                  {name}
                  {id === game.myId && ' (bạn)'}
                </span>
                {id === winner.id && <Trophy aria-label="Người thắng" size={18} strokeWidth={2.5} className="flex-none text-brick" />}
              </th>
              <td className="text-right tabular-nums">
                {completeColors(state, id).length}/{WINNING_COLORS}
              </td>
              <td className="text-right tabular-nums">{bankrupt ? 'Phá sản' : money(netWorth(state, id))}</td>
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
