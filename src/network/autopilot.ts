import { decideBotAction } from '../engine/botAI'
import { activePlayerId, tradeAnswererId } from '../engine/reducer'
import type { GameAction, GameState } from '../engine/types'

export interface AutoMove {
  action: GameAction
  /** A bot taking back its own offer. The host gives the other side much longer before letting it. */
  isWithdrawal: boolean
}

/** What happens to whoever lets the clock run out: the dice roll by themselves, and every offer is passed up. */
export function timeoutMove(state: GameState): GameAction {
  const playerId = activePlayerId(state)
  if (state.phase === 'ROLL') return { type: 'ROLL_DICE', playerId }
  if (state.phase === 'END_TURN') return { type: 'END_TURN', playerId }
  if (state.phase === 'ACTION') {
    if (state.choice === 'BUY') return { type: 'DECLINE_BUY', playerId }
    if (state.choice === 'UPGRADE') return { type: 'SKIP_UPGRADE', playerId }
    if (state.choice === 'BUYOUT') return { type: 'DECLINE_BUYOUT', playerId }
  }
  // A debt has to be paid, and a drawn card needs a tile: the way a bot would do it.
  const { action } = nextAutoMove(state, new Set([playerId]))!
  return action
}

/** The move the host has to make because no person will, or null while the game waits for a person. */
export function nextAutoMove(state: GameState, standIns: ReadonlySet<string>): AutoMove | null {
  // Nothing to decide here. Normally a screen reports that it has shown the walk, long before this is
  // due, but a phone with its screen off must not hold up the table.
  if (state.phase === 'MOVING') {
    return { action: { type: 'FINISH_MOVE', playerId: activePlayerId(state) }, isWithdrawal: false }
  }

  // Absent people are played by the bot most careful with their money. The real state still says
  // they are human, so there is nothing to undo when they come back.
  const table: GameState = {
    ...state,
    players: state.players.map((p) => (standIns.has(p.id) ? { ...p, bot: 'CAUTIOUS' } : p)),
  }
  const { trade } = table
  // An offer is for one side to answer; whoever has made it, asked in turn, would withdraw it.
  const answererId = trade && tradeAnswererId(trade)
  const order = trade ? [trade.toId, trade.fromId] : table.players.map((p) => p.id)
  for (const id of order.toSorted((a, b) => Number(b === answererId) - Number(a === answererId))) {
    const action = decideBotAction(table, id)
    if (action) return { action, isWithdrawal: trade !== null && id !== answererId }
  }
  return null
}
