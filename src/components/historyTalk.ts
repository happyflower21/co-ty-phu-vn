import type { Entry } from '../engine/chronicle'
import type { GameEvent, GameState } from '../engine/types'
import { headlineOf } from './newsTalk'
import { describeSide, nameFor } from './tableTalk'

/** What the lines of the history can be sorted by, with an ink for each. */
export const TOPICS = {
  DICE: { name: 'Xúc xắc', ink: '#67503d' },
  LAND: { name: 'Mua bán, xây nhà', ink: '#2f7d3b' },
  RENT: { name: 'Tiền thuê', ink: '#b9770e' },
  TRADE: { name: 'Đổi đất', ink: '#1f4f86' },
  AUCTION: { name: 'Đấu giá', ink: '#8b5e2a' },
  MONEY: { name: 'Thuế và thưởng', ink: '#1b7a4a' },
  CARD: { name: 'Cơ Hội, Khí Vận', ink: '#bb4723' },
  JAIL: { name: 'Vào tù, ra tù', ink: '#54473c' },
  END: { name: 'Phá sản', ink: '#a8321f' },
  ADMIN: { name: 'Admin can thiệp', ink: '#741e12' },
} as const
export type Topic = keyof typeof TOPICS

const TOPIC_OF: Record<GameEvent['kind'], Topic> = {
  START: 'DICE',
  ROLL: 'DICE',
  GO: 'MONEY',
  JACKPOT: 'MONEY',
  TAX: 'MONEY',
  CARD: 'CARD',
  FESTIVAL: 'CARD',
  BLACKOUT: 'CARD',
  RENT: 'RENT',
  BUY: 'LAND',
  BUILD: 'LAND',
  SELL: 'LAND',
  BUYOUT: 'LAND',
  MORTGAGE: 'LAND',
  UNMORTGAGE: 'LAND',
  MONOPOLY: 'LAND',
  UNSOLD: 'AUCTION',
  TRADE: 'TRADE',
  JAIL: 'JAIL',
  FREED: 'JAIL',
  BANKRUPT: 'END',
  ADMIN: 'ADMIN',
}

export const topicOf = ({ event, isAuction }: Entry): Topic => (isAuction ? 'AUCTION' : TOPIC_OF[event.kind])

/** What happened, to be read after the name of the player. */
export function lineOf({ event, isAuction, deal }: Entry, state: GameState, myId: string): string {
  const headline = headlineOf(event, state, myId)
  if (isAuction) return `Trúng đấu giá ${headline}`
  if (event.kind === 'BUY') return `Mua ${headline}`
  if (event.kind === 'ROLL') return `Đổ ${event.dice.join(' + ')} = ${headline}`
  if (event.kind === 'RENT') return `${headline}, trả cho ${nameFor(state, myId, event.toId)}`
  if (deal) return `${headline}: đưa ${describeSide(deal.give)}, nhận ${describeSide(deal.receive)}`
  return headline
}

/** The latest ones first. Empty strings let everything through. */
export const pickLines = (entries: readonly Entry[], playerId: string, topic: Topic | ''): Entry[] =>
  entries
    .filter((entry) => {
      const { event } = entry
      if (topic && topicOf(entry) !== topic) return false
      return !playerId || event.playerId === playerId || ('toId' in event && event.toId === playerId)
    })
    .reverse()
