import { ChevronDown, RotateCcw } from 'lucide-react'
import { completeColors, getFinalRankings, netWorth, WINNING_COLORS } from '../engine/reducer'
import type { GameState, Player } from '../engine/types'
import type { Multiplayer } from '../hooks/useMultiplayerGame'
import { clockText } from '../network/pace'
import { money } from '../scene/print'
import { statsOf, titlesOf } from './resultTalk'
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
  const { tallies } = game.story
  const ranking = getFinalRankings(state)
  const titles = titlesOf(state, tallies)
  // A guest who has lost the host has nobody to wait for.
  const isHostGone = !game.isHost && game.presence[state.hostId] !== 'ONLINE'
  return (
    <section
      role="dialog"
      aria-labelledby="result"
      className="sheet absolute top-1/2 left-1/2 z-26 grid max-h-[calc(100%-1rem)] w-[min(34rem,calc(100%-1rem))] -translate-1/2 justify-items-center gap-3 overflow-y-auto px-6 max-sm:portrait:px-4.5 pt-5 pb-7 motion-safe:animate-lay-down sm:px-9 landscape:max-lg:w-[min(42rem,calc(100%-1rem))] landscape:max-lg:grid-cols-[9rem_1fr] landscape:max-lg:gap-x-6 landscape:max-lg:gap-y-2 landscape:max-lg:pt-4 landscape:max-lg:pb-5"
    >
      <TokenFigure token={winner.token} className="w-28 max-sm:portrait:w-20 landscape:max-lg:row-span-2 landscape:max-lg:w-full landscape:max-lg:self-start [@media(height<52rem)]:lg:w-18" />
      <h2 id="result" className="text-center text-2xl leading-tight font-extrabold text-balance text-brick max-sm:portrait:text-xl lg:text-3xl landscape:max-lg:text-lg">
        {situation(state, game.myId!)}
      </h2>
      <table className="w-full">
        <thead className="text-left text-sm">
          <tr>
            <th className="pb-1 text-center font-bold">Hạng</th>
            <th className="pb-1 pl-1 font-bold">Người chơi</th>
            <th className="pb-1 pl-3 text-right font-bold whitespace-nowrap max-sm:hidden">Nhóm màu</th>
            <th className="pb-1 pr-1 pl-3 text-right font-bold whitespace-nowrap">Tổng tài sản</th>
          </tr>
        </thead>
        <tbody>
          {ranking.map((player, i) => {
            const { id, name, token, bankrupt } = player
            const colors = `${completeColors(state, id).length}${state.rules.survivalMode ? '' : `/${WINNING_COLORS}`}`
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
                      {titles[id]?.map((title) => (
                        <span key={title} className="mt-0.5 mr-1 inline-block rounded-sm border border-[#b08a4c] bg-[#fffdf6] px-1.5 text-[13px] leading-snug font-bold text-[#7a4a12]">
                          {title}
                        </span>
                      ))}
                    </span>
                  </span>
                </th>
                <td className="text-right tabular-nums max-sm:hidden">{colors}</td>
                <td className="pr-1 pl-3 text-right tabular-nums">
                  {money(netWorth(state, id))}
                  <span className="block text-sm font-bold whitespace-nowrap text-ink-soft sm:hidden">{colors} nhóm màu</span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <details className="group w-full landscape:max-lg:col-span-2" open={matchMedia('(height >= 56rem)').matches}>
        <summary className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md font-bold">
          Thống kê trận
          {game.matchLengthSec !== null && ` · ${clockText(Math.round(game.matchLengthSec))}`} · {state.turn} lượt
          <ChevronDown aria-hidden size={18} className="transition-[rotate] group-open:rotate-180" />
        </summary>
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr>
              <th className="w-[34%]" />
              {ranking.map(({ id, name, token }) => (
                <th key={id} className="pb-1 text-center font-bold">
                  <TokenFigure token={token} className="mx-auto w-9" />
                  <span className="block truncate">{name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {statsOf(state, tallies).map(({ name, values }) => (
              <tr key={name} className="border-t border-print">
                <th scope="row" className="py-1 text-left leading-tight font-medium">
                  {name}
                </th>
                {ranking.map(({ id }) => (
                  <td key={id} className="text-center font-bold tabular-nums">
                    {values[id]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      {state.isTampered && <p className="text-center text-sm font-bold text-brick landscape:max-lg:col-span-2">Ván này có Admin can thiệp nên không tính vào thành tích.</p>}
      {!game.isHost && (
        <p className="text-center text-[15px] landscape:max-lg:col-span-2">
          {isHostGone ? 'Chủ phòng đã rời đi.' : 'Chủ phòng bấm Chơi lại là cả nhóm về phòng chờ cũ.'}
        </p>
      )}
      <div className="sticky -bottom-7 -mb-7 flex w-full justify-center gap-2 bg-paper pt-1 pb-5 sm:gap-3 landscape:max-lg:col-span-2 landscape:max-lg:-bottom-5 landscape:max-lg:-mb-5 landscape:max-lg:pb-4.5">
        <button type="button" className="btn max-sm:flex-1 max-sm:px-1 max-sm:text-[15px]" onClick={onFold}>
          Xem bàn cờ
        </button>
        <button type="button" className="btn max-sm:flex-1 max-sm:px-1 max-sm:text-[15px]" onClick={game.leaveRoom}>
          Về sảnh
        </button>
        {game.isHost && (
          <button type="button" className="btn btn-brick max-sm:flex-1 max-sm:px-1" onClick={game.rematch}>
            <RotateCcw aria-hidden size={18} />
            Chơi lại
          </button>
        )}
      </div>
    </section>
  )
}
