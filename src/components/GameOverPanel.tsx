import { completeColors, getFinalRankings, netWorth, WINNING_COLORS } from '../engine/reducer'
import type { GameState, Player } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { money } from '../scene/print'
import { situation } from './tableTalk'
import TokenFigure from './TokenFigure'

/** Gold, silver, bronze, and wood for whoever gets no medal. */
const MEDALS = [
  { face: '#e8b64a', rim: '#8a5f1f' },
  { face: '#d3d5d0', rim: '#71746f' },
  { face: '#d39a66', rim: '#7d4a22' },
  { face: '#c3a47c', rim: '#6e4320' },
]

/** On a ribbon, except for the wooden one. */
function Medal({ place }: { place: number }) {
  const { face, rim } = MEDALS[place - 1]
  return (
    <svg viewBox="0 0 40 44" className="mx-auto h-9 landscape:max-lg:mx-0 landscape:max-lg:h-8" aria-hidden="true">
      {place < 4 && <path d="M9 1h9l5 17h-9zM31 1h-9l-5 17h9z" fill="#a8321f" stroke="#741e12" strokeLinejoin="round" />}
      <circle cx="21" cy="29.5" r="13.5" fill="#2f2018" opacity="0.25" />
      <circle cx="20" cy="28.5" r="13.5" fill={face} stroke={rim} strokeWidth="1.8" />
      <circle cx="20" cy="28.5" r="10" fill="none" stroke={rim} strokeWidth="1" strokeDasharray="1.6 1.6" />
      {place < 4 ? (
        <path d="M20 21l2.3 4.8 5.2.7-3.8 3.6 1 5.2-4.7-2.6-4.7 2.6 1-5.2-3.8-3.6 5.2-.7z" fill="#fffaf0" stroke={rim} strokeWidth="0.8" />
      ) : (
        <path d="M13 26c4 2 10-2 14 0M13 31c4 2 10-2 14 0" fill="none" stroke={rim} strokeWidth="1.2" />
      )}
    </svg>
  )
}

const fateOf = ({ id, bankrupt, eliminatedAtTurn }: Player, winnerId: string | null): string =>
  id === winnerId ? 'Người chiến thắng' : bankrupt ? `Phá sản ở lượt ${eliminatedAtTurn}` : 'Trụ tới hết ván'

/** Who has won and why, in which place everybody else has ended up, and what they have got together. */
export default function GameOverPanel({ game, state, onFold }: { game: Multiplayer; state: GameState; onFold: () => void }) {
  const winner = state.players.find((p) => p.id === state.winnerId)!
  return (
    <section
      role="dialog"
      aria-labelledby="result"
      className="sheet absolute top-1/2 left-1/2 z-26 grid max-h-[calc(100%-1rem)] w-[min(34rem,calc(100%-1rem))] -translate-1/2 justify-items-center gap-3 overflow-y-auto px-6 max-sm:portrait:px-4.5 pt-5 pb-7 motion-safe:animate-lay-down sm:px-9 landscape:max-lg:w-[min(42rem,calc(100%-1rem))] landscape:max-lg:grid-cols-[9rem_1fr] landscape:max-lg:gap-x-6 landscape:max-lg:gap-y-2 landscape:max-lg:pt-4 landscape:max-lg:pb-5"
    >
      <TokenFigure token={winner.token} className="w-28 max-sm:portrait:w-20 landscape:max-lg:row-span-2 landscape:max-lg:w-full landscape:max-lg:self-center" />
      <h2 id="result" className="text-center text-2xl leading-tight font-extrabold text-balance text-brick max-sm:portrait:text-xl lg:text-3xl landscape:max-lg:text-lg">
        {situation(state, game.myId!)}
      </h2>
      <table className="w-full">
        <thead className="text-left text-sm">
          <tr>
            <th className="pb-1 text-center font-bold">Hạng</th>
            <th className="pb-1 pl-1 font-bold">Người chơi</th>
            <th className="pb-1 text-right font-bold max-sm:hidden">Nhóm màu</th>
            <th className="pb-1 pr-1 text-right font-bold">Tổng tài sản</th>
          </tr>
        </thead>
        <tbody>
          {getFinalRankings(state).map((player, i) => {
            const { id, name, token, bankrupt } = player
            return (
              <tr key={id} className={`border-t border-print ${id === winner.id ? 'bg-[#f6e3b4]/60 font-extrabold' : ''}`}>
                <td className="w-14 py-1.5 text-center text-[13px] leading-tight font-extrabold whitespace-nowrap landscape:max-lg:w-20 landscape:max-lg:py-0.5">
                  <span className="landscape:max-lg:flex landscape:max-lg:items-center landscape:max-lg:gap-1">
                    <Medal place={i + 1} />
                    Hạng {i + 1}
                  </span>
                </td>
                <th scope="row" className="py-1.5 pl-1 text-left font-[inherit] landscape:max-lg:py-0.5">
                  <span className="flex items-center gap-2">
                    <TokenFigure token={token} className={`w-10 flex-none max-sm:w-8 landscape:max-lg:w-7 ${bankrupt ? 'grayscale' : ''}`} />
                    <span className="min-w-0 leading-tight break-words">
                      {name}
                      {id === game.myId && ' (bạn)'}
                      <span className={`block text-sm font-bold ${bankrupt ? 'text-brick' : id === winner.id ? 'text-leaf' : 'text-ink-soft'}`}>
                        {fateOf(player, state.winnerId)}
                      </span>
                    </span>
                  </span>
                </th>
                <td className="text-right tabular-nums max-sm:hidden">
                  {completeColors(state, id).length}
                  {!state.rules.survivalMode && `/${WINNING_COLORS}`}
                </td>
                <td className="pr-1 text-right tabular-nums">{money(netWorth(state, id))}</td>
              </tr>
            )
          })}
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
