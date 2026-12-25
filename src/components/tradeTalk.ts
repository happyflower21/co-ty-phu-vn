import { deedAt } from '../engine/boardData'
import { activePlayerId, applyAction, completeColors, getActionError, JAIL_FINE, OFFERS_PER_TURN, playersInGame, tradeAnswererId } from '../engine/reducer'
import type { GameState, TradeOffer, TradeSide } from '../engine/types'
import { GROUP_NAMES, type Picks } from '../scene/print'
import { nameFor, upperFirst } from './tableTalk'

// What an exchange of land is worth and where it leads, as one of the two players sees it.

export interface Terms {
  give: TradeSide
  receive: TradeSide
}

/** An offer that is still being written. */
export interface Draft {
  toId: string
  terms: Terms
  /** The offer that this is meant to replace, unless it is the first one. */
  counterTo: string | null
  /** It is dropped when this turn is over. */
  turn: number
}

export const NOTHING: TradeSide = { cash: 0, tiles: [], jailCards: 0 }

/** At the prices printed on the deeds. A card is worth the fine that it saves. */
export const sideValue = ({ cash, tiles, jailCards }: TradeSide): number =>
  tiles.reduce((sum, tile) => sum + deedAt(tile).price, cash + jailCards * JAIL_FINE)

export interface Consequence {
  text: string
  /** GOOD for this player, a WARNING, or an ALARM when it could end the game. */
  tone: 'GOOD' | 'WARNING' | 'ALARM'
}

/** What would change for both of them if the other one said yes. Played through by the engine itself, so nothing is forgotten. */
export function consequencesOf(state: GameState, myId: string, otherId: string, terms: Terms): Consequence[] {
  const trade: TradeOffer = { id: 'draft', fromId: myId, toId: otherId, ...terms }
  const before: GameState = { ...state, phase: 'END_TURN', trade }
  const after = applyAction(before, { type: 'RESPOND_TRADE', tradeId: trade.id, accept: true, playerId: otherId }, Math.random)
  if (after === before) return []
  const other = upperFirst(nameFor(state, myId, otherId))
  if (after.winnerId) {
    return after.winnerId === myId
      ? [{ text: 'Đổi xong là bạn gom đủ 3 nhóm màu và thắng ngay!', tone: 'GOOD' }]
      : [{ text: `Đổi xong là ${other} gom đủ 3 nhóm màu và thắng ngay!`, tone: 'ALARM' }]
  }
  const changes = (from: GameState, to: GameState, id: string) => {
    const had = completeColors(from, id)
    return completeColors(to, id).filter((color) => !had.includes(color)).map((color) => GROUP_NAMES[color])
  }
  const perks = 'tiền thuê gấp đôi, được xây Khách sạn'
  return [
    ...changes(before, after, otherId).map((color): Consequence => ({ text: `${other} sẽ trọn nhóm ${color}: ${perks}.`, tone: 'WARNING' })),
    ...changes(after, before, myId).map((color): Consequence => ({ text: `Bạn sẽ mất nhóm ${color} đang trọn.`, tone: 'WARNING' })),
    ...changes(before, after, myId).map((color): Consequence => ({ text: `Bạn sẽ trọn nhóm ${color}: ${perks}.`, tone: 'GOOD' })),
  ]
}

/** Why this draft cannot be sent right now, or null. */
export const draftError = (state: GameState, myId: string, { toId, terms, counterTo }: Draft): string | null =>
  getActionError(
    state,
    counterTo
      ? { type: 'COUNTER_TRADE', tradeId: counterTo, ...terms, playerId: myId }
      : { type: 'PROPOSE_TRADE', toId, ...terms, playerId: myId },
  )

/** Whether this player may put an offer of their own on the table now. */
export function canPropose(state: GameState, myId: string): boolean {
  const { phase, trade, tradesThisTurn } = state
  if ((phase !== 'ROLL' && phase !== 'END_TURN') || trade || tradesThisTurn >= OFFERS_PER_TURN) return false
  return activePlayerId(state) === myId && playersInGame(state).length > 1
}

/** Whether a draft can still be sent, now or later in the turn. Until then, it is only out of sight. */
export function isDraftOpen(state: GameState, myId: string, { counterTo, turn }: Draft): boolean {
  if (counterTo === null) return state.turn === turn && canPropose(state, myId)
  const { trade } = state
  return trade?.id === counterTo && tradeAnswererId(trade) === myId
}

/** The tiles that are changing hands, to be lit up on the board. */
export function tilesInPlay({ give, receive }: Terms): Picks | null {
  const tiles = [...give.tiles, ...receive.tiles]
  return tiles.length > 0 ? new Map(tiles.map((tile) => [tile, null])) : null
}
