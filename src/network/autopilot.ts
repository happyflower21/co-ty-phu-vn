import { decideBotAction } from '../engine/botAI'
import { activePlayerId } from '../engine/reducer'
import type { GameAction, GameState } from '../engine/types'

export interface AutoMove {
  action: GameAction
  /** A bot taking back its own offer. The host gives the other side much longer before letting it. */
  isWithdrawal: boolean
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
  // An offer is for its receiver to answer; its proposer, asked in turn, would withdraw it.
  const order = trade ? [trade.toId, trade.fromId] : table.players.map((p) => p.id)
  for (const id of order) {
    const action = decideBotAction(table, id)
    if (action) return { action, isWithdrawal: id === trade?.fromId }
  }
  return null
}
