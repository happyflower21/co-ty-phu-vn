import { NO_TALLY, type Chronicle, type Tally } from '../engine/chronicle'
import { OWNABLE_TILES } from '../engine/boardData'
import { completeColors, getFinalRankings, netWorth, WINNING_COLORS } from '../engine/reducer'
import type { GameState, Player } from '../engine/types'
import { money } from '../scene/print'

type Tallies = Chronicle['tallies']

const tilesOf = (state: GameState, id: string): number => OWNABLE_TILES.filter((i) => state.properties[i].ownerId === id).length

/** The rows below the ranking: a name, and what it comes to for each player. */
export function statsOf(state: GameState, tallies: Tallies): { name: string; values: Record<string, string | number> }[] {
  const row = (name: string, valueOf: (player: Player, tally: Tally) => string | number) => ({
    name,
    values: Object.fromEntries(state.players.map((player) => [player.id, valueOf(player, tallies[player.id] ?? NO_TALLY)])),
  })
  return [
    row('Tổng tài sản', ({ id }) => money(netWorth(state, id))),
    row('Tiền mặt còn lại', ({ cash }) => money(cash)),
    row('Tiền thuê đã thu', (_, { rentIn }) => money(rentIn)),
    row('Tiền thuê đã trả', (_, { rentOut }) => money(rentOut)),
    row('Đất sở hữu', ({ id }) => tilesOf(state, id)),
    row('Công trình đã xây', (_, { built }) => built),
    row('Nhóm màu trọn', ({ id }) => completeColors(state, id).length + (state.rules.survivalMode ? '' : `/${WINNING_COLORS}`)),
    row('Lần vào tù', (_, { jailed }) => jailed),
    row('Lần đổ đôi', (_, { doubles }) => doubles),
  ]
}

/** One player at most for each title: whoever did most of it, the better place deciding between equals. */
export function titlesOf(state: GameState, tallies: Tallies): Record<string, string[]> {
  const ranking = getFinalRankings(state).map(({ id }) => id)
  const titles: Record<string, string[]> = {}
  const award = (title: string, countOf: (id: string, tally: Tally) => number) => {
    const counts = ranking.map((id) => countOf(id, tallies[id] ?? NO_TALLY))
    const most = Math.max(...counts)
    if (most > 0) (titles[ranking[counts.indexOf(most)]] ??= []).push(title)
  }
  award('Trùm bất động sản', (id) => tilesOf(state, id))
  award('Vua thu tiền thuê', (_, { rentIn }) => rentIn)
  award('Đại gia xây dựng', (_, { built }) => built)
  award('Vua đấu giá', (_, { auctions }) => auctions)
  award('Thánh đổ đôi', (_, { doubles }) => doubles)
  award('Khách quen nhà tù', (_, { jailed }) => jailed)
  return titles
}
