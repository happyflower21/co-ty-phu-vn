import { BOARD, OWNABLE_TILES } from '../engine/boardData'
import { JAIL_FINE, MAX_JAIL_TURNS } from '../engine/reducer'
import type { GameState, PropertyState } from '../engine/types'
import type { Presence } from '../network/protocol'
import { money } from '../scene/print'

/** MISSING: the host, for a guest who has lost them. */
export type Standing = Presence | 'MISSING'
export const STANDING_NAMES: Record<Standing, string> = {
  ONLINE: 'Online',
  OFFLINE: 'Đang kết nối lại',
  STAND_IN: 'Bot đang chơi thay',
  MISSING: 'Mất kết nối',
}
const STANDING_HINTS: Record<Exclude<Standing, 'ONLINE'>, string> = {
  OFFLINE: 'Chỗ vẫn được giữ, đợi lâu quá thì bot chơi thay.',
  STAND_IN: 'Người chơi vào lại là được chơi tiếp ngay.',
  MISSING: 'Ván đang tạm dừng để đợi chủ phòng.',
}

/** A badge on the card of a player: something they hold, or something that holds them up. */
export interface Status {
  icon: 'DEBT' | 'OFFLINE' | 'JAIL' | 'DOUBLES' | 'JAIL_CARD' | 'FESTIVAL' | 'BLACKOUT'
  /** Printed next to the icon. */
  label?: string
  /** What it means, for whoever points at it. */
  text: string
  /** Framed in red, or blinking on top of that. */
  tone?: 'RED' | 'ALARM'
}

/** The most urgent one first. A player who has gone bankrupt has none. */
export function statusesOf(state: GameState, id: string, standing: Standing | null): Status[] {
  const { turn, debts, doublesCount, canRoll, properties } = state
  const { cash, inJail, jailTurns, jailCards, bankrupt } = state.players.find((p) => p.id === id)!
  if (bankrupt) return []
  const statuses: Status[] = []

  const owed = debts.reduce((sum, { debtorId, amount }) => sum + (debtorId === id ? amount : 0), 0)
  if (owed > cash) {
    const text = `Đang thiếu tiền — Cần bán nhà/thế chấp để trả ${money(owed)}.`
    statuses.push({ icon: 'DEBT', text, tone: 'ALARM' })
  }
  if (standing && standing !== 'ONLINE') {
    statuses.push({ icon: 'OFFLINE', text: `${STANDING_NAMES[standing]}. ${STANDING_HINTS[standing]}`, tone: 'RED' })
  }
  if (inJail) {
    const stay = `${jailTurns + 1}/${MAX_JAIL_TURNS}`
    const wayOut =
      jailTurns + 1 < MAX_JAIL_TURNS
        ? `Đổ đôi, nộp ${money(JAIL_FINE)} hoặc dùng Giấy Thoát Tù để ra.`
        : `Lần này không đổ được đôi thì phải nộp ${money(JAIL_FINE)}.`
    statuses.push({ icon: 'JAIL', label: `Tù ${stay}`, text: `Đang ở Trong Tù, lượt ${stay}. ${wayOut}`, tone: 'RED' })
  }
  // The row of doubles ends with the first roll that is none. A debt can make somebody else the active player.
  if (doublesCount > 0 && canRoll && state.players[state.currentPlayerIndex].id === id) {
    statuses.push({
      icon: 'DOUBLES',
      label: `×${doublesCount}`,
      ...(doublesCount === 1
        ? { text: 'Vừa đổ đôi nên được đổ thêm lần nữa.' }
        : { text: 'Cảnh báo: Đổ đôi lần 3 sẽ vào tù!', tone: 'ALARM' as const }),
    })
  }
  if (jailCards.length > 0) {
    // On a crowded card, only the text says how many.
    const [label, count] = jailCards.length > 1 ? [`×${jailCards.length}`, `${jailCards.length} `] : [undefined, '']
    statuses.push({ icon: 'JAIL_CARD', label, text: `${count}Giấy Thoát Tù — Dùng để ra tù miễn phí` })
  }

  const effect = (icon: 'FESTIVAL' | 'BLACKOUT', until: 'festivalUntil' | 'blackoutUntil', title: string, what: string) => {
    const lasts = (property: PropertyState) => property.ownerId === id && property[until] >= turn
    const tiles = OWNABLE_TILES.filter((i) => lasts(properties[i]))
    if (tiles.length === 0) return
    const places = tiles.map((i) => {
      // Without the turn that is going on.
      const left = properties[i][until] - turn
      return `${BOARD[i].name} (${left > 0 ? `còn ${left} lượt` : 'lượt cuối'})`
    })
    const label = tiles.length > 1 ? `×${tiles.length}` : undefined
    statuses.push({ icon, label, text: `${title}: ${places.join(', ')} ${what}` })
  }
  effect('FESTIVAL', 'festivalUntil', 'Lễ Hội', 'đang được nhân đôi tiền thuê.')
  effect('BLACKOUT', 'blackoutUntil', 'Cúp Điện', 'không thu được tiền thuê.')
  return statuses
}
