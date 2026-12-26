import { BOARD } from '../engine/boardData'
import { cardById } from '../engine/cardsData'
import type { AdminAction, Card, GameEvent, GameState } from '../engine/types'
import { DECK_INK, GROUP_INK, GROUP_NAMES, money } from '../scene/print'
import { nameFor, upperFirst } from './tableTalk'

// What has just happened, in words: a few for the bar at the top, more for the card in the middle.

const DECKS = { CHANCE: 'Cơ Hội', FORTUNE: 'Khí Vận' } as const

/** What a drawn card comes down to. */
function outcomeOf({ effect }: Card, amount: number): string {
  switch (effect.kind) {
    case 'MOVE_TO':
      return `Đi tới ${BOARD[effect.tile].name}`
    case 'MOVE_NEAREST':
      return effect.tileKind === 'STATION' ? 'Tới ga, sân bay gần nhất' : 'Tới công ty gần nhất'
    case 'MOVE_BY':
      return effect.steps < 0 ? `Lùi lại ${-effect.steps} ô` : `Tiến lên ${effect.steps} ô`
    case 'GO_TO_JAIL':
      return 'Vào tù ngay'
    case 'JAIL_FREE':
      return 'Được Giấy Thoát Tù'
    case 'FESTIVAL':
      return 'rút thẻ Lễ Hội'
    case 'BLACKOUT':
      return 'Cúp Điện'
    case 'MONEY':
      return `${effect.amount > 0 ? 'Nhận' : 'Trả'} ${money(Math.abs(effect.amount))}`
    case 'MONEY_EACH':
      return effect.amount > 0 ? `Mỗi người tặng ${money(effect.amount)}` : `Trả mỗi người ${money(-effect.amount)}`
    case 'REPAIR':
      return amount === 0 ? 'Chưa có nhà, khỏi sửa' : `Sửa nhà hết ${money(-amount)}`
  }
}

/** What the host has done from the dashboard, and to whom. */
const ADMIN_DEEDS: Record<AdminAction['type'], (name: string) => string> = {
  ADMIN_RIG_DICE: () => 'chỉnh xúc xắc',
  ADMIN_SET_CASH: (name) => `chỉnh tiền của ${name}`,
  ADMIN_TELEPORT: (name) => `dời quân của ${name}`,
  ADMIN_SET_PROPERTY: () => 'sửa một ô đất',
  ADMIN_GRANT_MONOPOLY: (name) => `tặng đất cho ${name}`,
  ADMIN_SET_JAIL: (name) => `đổi chuyện tù tội của ${name}`,
  ADMIN_TRIGGER_CARD: (name) => `đưa một lá bài cho ${name}`,
  ADMIN_FORCE_DEBT: (name) => `bắt ${name} trả nợ`,
  ADMIN_FORCE_BANKRUPT: (name) => `cho ${name} phá sản`,
  ADMIN_FORCE_NEXT_TURN: (name) => `chuyển lượt cho ${name}`,
  ADMIN_APPLY_PRESET: () => 'xếp lại đất trên bàn',
  ADMIN_LOAD_STATE: () => 'nạp một thế cờ khác',
}

/** Whose news it is, unless that goes without saying. */
export const whoseNews = (event: GameEvent, state: GameState, myId: string): string | null => {
  if (event.kind === 'ADMIN') return 'Admin'
  return event.kind === 'START' || event.kind === 'UNSOLD' ? null : upperFirst(nameFor(state, myId, event.playerId))
}

/** An event in a few words, to be read after the name. */
export function headlineOf(event: GameEvent, state: GameState, myId: string): string {
  const place = 'tile' in event ? BOARD[event.tile].name : ''
  switch (event.kind) {
    case 'START':
      return 'Trận đấu bắt đầu!'
    case 'ROLL': {
      const [a, b] = event.dice
      return `${a + b}${a === b ? ' ĐỔ ĐÔI' : ''}`
    }
    case 'GO':
      return `Qua Xuất Phát +${money(event.amount)}`
    case 'JACKPOT':
      return `Trúng Quỹ Đỗ Xe +${money(event.amount)}`
    case 'CARD':
      return outcomeOf(cardById(event.cardId), event.amount)
    case 'TAX':
      return `${place} -${money(event.amount)}`
    case 'RENT':
      return `Tiền thuê ${place} -${money(event.amount)}`
    case 'BUY':
      return `${place}${event.level ? ` Cấp ${event.level}` : ''} -${money(event.amount)}`
    case 'BUILD':
      return `${place} lên Cấp ${event.level} -${money(event.amount)}`
    case 'SELL':
      return `Bán bớt nhà ${place} +${money(event.amount)}`
    case 'BUYOUT':
      return `Mua lại ${place} -${money(event.amount)}`
    case 'MORTGAGE':
      return `Thế chấp ${place} +${money(event.amount)}`
    case 'UNMORTGAGE':
      return `Chuộc lại ${place} -${money(event.amount)}`
    case 'UNSOLD':
      return `${place} chưa ai mua`
    case 'FESTIVAL':
      return `Lễ hội ở ${place}`
    case 'BLACKOUT':
      return `Cúp điện ${place}`
    case 'TRADE':
      return `Đổi đất với ${nameFor(state, myId, event.toId)}`
    case 'MONOPOLY':
      return `Độc quyền khu ${GROUP_NAMES[event.group]}`
    case 'JAIL':
      return 'Vào tù'
    case 'FREED':
      return 'Ra tù'
    case 'BANKRUPT':
      return 'Phá sản'
    case 'ADMIN':
      return ADMIN_DEEDS[event.action](nameFor(state, myId, event.playerId))
  }
}

export type Art =
  | 'AHEAD'
  | 'BACK'
  | 'GAIN'
  | 'LOSS'
  | 'JAIL'
  | 'FREE'
  | 'FESTIVAL'
  | 'BLACKOUT'
  | 'REPAIR'
  | 'TAX'
  | 'PARKING'
  | 'MONOPOLY'

export interface Spotlight {
  /** Printed large on the back of the card. */
  title: string
  ink: string
  art: Art
  /** What the drawn card tells, up to what it demands: that is the result. */
  story: string | null
  result: string
  who: string
}

const CARD_ART: Record<Exclude<Card['effect']['kind'], 'MONEY' | 'MONEY_EACH' | 'MOVE_BY'>, Art> = {
  MOVE_TO: 'AHEAD',
  MOVE_NEAREST: 'AHEAD',
  GO_TO_JAIL: 'JAIL',
  JAIL_FREE: 'FREE',
  REPAIR: 'REPAIR',
  FESTIVAL: 'FESTIVAL',
  BLACKOUT: 'BLACKOUT',
}

function artOf({ effect }: Card): Art {
  if (effect.kind === 'MOVE_BY') return effect.steps < 0 ? 'BACK' : 'AHEAD'
  if (effect.kind === 'MONEY' || effect.kind === 'MONEY_EACH') return effect.amount > 0 ? 'GAIN' : 'LOSS'
  return CARD_ART[effect.kind]
}

/** What the card in the middle of the screen shows, or null for events that do not get one. */
export function spotlightOf(event: GameEvent, before: GameEvent | undefined, state: GameState, myId: string): Spotlight | null {
  const who = upperFirst(nameFor(state, myId, event.playerId))
  switch (event.kind) {
    case 'CARD': {
      const card = cardById(event.cardId)
      const title = DECKS[card.deck]
      return {
        title,
        ink: DECK_INK[card.deck],
        art: artOf(card),
        story: card.text.slice(0, card.text.lastIndexOf('. ') + 1),
        result: outcomeOf(card, event.amount),
        who: `${who} rút thẻ ${title}`,
      }
    }
    case 'TAX':
      return {
        title: 'Thuế',
        ink: '#a8662a',
        art: 'TAX',
        story: null,
        result: `Nộp ${money(event.amount)}`,
        who: `${who} dừng ở ô ${BOARD[event.tile].name}`,
      }
    case 'JAIL':
      return {
        title: 'Vào Tù',
        ink: '#54473c',
        art: 'JAIL',
        story: null,
        result: 'Vào tù!',
        who:
          before?.kind === 'ROLL'
            ? `${who} đổ đôi 3 lần liên tiếp`
            : before?.kind === 'ADMIN' && before.action === 'ADMIN_SET_JAIL'
              ? `Admin tống ${nameFor(state, myId, event.playerId)} vào tù`
              : `${who} dừng đúng ô Vào Tù`,
      }
    case 'JACKPOT':
      return {
        title: 'Quỹ Đỗ Xe',
        ink: '#1f4f86',
        art: 'PARKING',
        story: null,
        result: `Nhận ${money(event.amount)}`,
        who: `${who} trúng Quỹ Đỗ Xe`,
      }
    case 'MONOPOLY':
      return {
        title: 'Monopoly',
        ink: GROUP_INK[event.group],
        art: 'MONOPOLY',
        story: null,
        result: `Độc quyền khu ${GROUP_NAMES[event.group]}`,
        who: `${who} thu tiền thuê x2, được xây Khách sạn`,
      }
    default:
      return null
  }
}
