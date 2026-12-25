import type { GameEvent, GameState, TradeOffer } from './types'

/** One line of the match so far. */
export interface Entry {
  /** Goes up by one from line to line. */
  id: number
  turn: number
  event: GameEvent
  /** With a BUY: the deed went under the hammer. */
  isAuction?: true
  /** With a TRADE: what changed hands. */
  deal?: Pick<TradeOffer, 'give' | 'receive'>
}

/** What a player has done since the start, as far as the final state does not show it. */
export interface Tally {
  rentIn: number
  rentOut: number
  built: number
  jailed: number
  doubles: number
  auctions: number
}

/** The story of a match. Too long for the state, which goes to everybody with every move, so each screen keeps its own. */
export interface Chronicle {
  /** The latest ones, the oldest first. */
  entries: Entry[]
  tallies: Record<string, Tally>
}

export const HISTORY_LENGTH = 100
export const NO_CHRONICLE: Chronicle = { entries: [], tallies: {} }
export const NO_TALLY: Tally = { rentIn: 0, rentOut: 0, built: 0, jailed: 0, doubles: 0, auctions: 0 }

/** Adds what the move from one state to the next has led to. */
export function chronicle({ entries, tallies }: Chronicle, before: GameState, { news }: GameState): Chronicle {
  const counted = { ...tallies }
  const count = (playerId: string, what: keyof Tally, by = 1) => {
    const tally = counted[playerId] ?? NO_TALLY
    counted[playerId] = { ...tally, [what]: tally[what] + by }
  }
  let id = entries.at(-1)?.id ?? 0
  const added = news.map((event): Entry => {
    const entry: Entry = { id: ++id, turn: before.turn, event }
    const { playerId } = event
    if (event.kind === 'ROLL' && event.dice[0] === event.dice[1]) count(playerId, 'doubles')
    else if (event.kind === 'JAIL') count(playerId, 'jailed')
    else if (event.kind === 'BUILD') count(playerId, 'built')
    else if (event.kind === 'RENT') {
      count(playerId, 'rentOut', event.amount)
      count(event.toId, 'rentIn', event.amount)
    } else if (event.kind === 'BUY') {
      if (event.level > 0) count(playerId, 'built', event.level)
      if (before.auction) {
        count(playerId, 'auctions')
        entry.isAuction = true
      }
    } else if (event.kind === 'TRADE' && before.trade) {
      const { give, receive } = before.trade
      entry.deal = { give, receive }
    }
    return entry
  })
  return { entries: [...entries, ...added].slice(-HISTORY_LENGTH), tallies: counted }
}
