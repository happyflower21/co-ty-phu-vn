import { describe, expect, it } from 'vitest'
import { chronicle, HISTORY_LENGTH, NO_CHRONICLE, NO_TALLY, type Chronicle } from '../chronicle'
import { applyAction } from '../reducer'
import type { GameAction, GameState } from '../types'
import { act, landOn, newGame, own, roll, setPlayer, skipTurn } from './helpers'

const LANDMARK = 39
const NONE = { cash: 0, tiles: [], jailCards: 0 }

/** Plays the moves one after the other and writes them down. */
function follow(s: GameState, moves: GameAction[], story: Chronicle = NO_CHRONICLE) {
  for (const move of moves) {
    const next = act(s, move)
    story = chronicle(story, s, next)
    s = next
  }
  return { s, story }
}

describe('chronicle', () => {
  it('tells an auction from a purchase, and counts what was built along with the land', () => {
    const s = landOn(newGame(), LANDMARK)
    const { story } = follow(s, [
      { type: 'DECLINE_BUY', playerId: 'a' },
      { type: 'PLACE_BID', playerId: 'b', amount: 100 },
      { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 1 },
    ])
    expect(story.entries).toEqual([
      { id: 1, turn: 1, isAuction: true, event: { playerId: 'b', kind: 'BUY', tile: LANDMARK, level: 0, amount: 100 } },
    ])
    expect(story.tallies).toEqual({ b: { ...NO_TALLY, auctions: 1 } })

    const bought = follow(s, [{ type: 'BUY_PROPERTY', playerId: 'a', level: 2 }]).story
    expect(bought.entries[0].isAuction).toBeUndefined()
    expect(bought.tallies.a).toEqual({ ...NO_TALLY, built: 2 })
  })

  it('keeps what changed hands in a trade', () => {
    const s = own(newGame(), 'b', [LANDMARK])
    const [give, receive] = [{ ...NONE, cash: 600 }, { ...NONE, tiles: [LANDMARK] }]
    const { story } = follow(s, [
      { type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b', give, receive },
      { type: 'RESPOND_TRADE', playerId: 'b', tradeId: '1-1', accept: true },
    ])
    expect(story.entries).toEqual([{ id: 1, turn: 1, event: { playerId: 'a', kind: 'TRADE', toId: 'b' }, deal: { give, receive } }])
  })

  it('counts rent on both sides, doubles and visits to jail', () => {
    const s = skipTurn(own(newGame(), 'a', [LANDMARK]))
    const before = setPlayer(s, 'b', { position: 36 })
    const rolled = applyAction(before, { type: 'ROLL_DICE', playerId: 'b' }, () => 0.2) // two twos
    expect(chronicle(NO_CHRONICLE, before, rolled).tallies).toEqual({ b: { ...NO_TALLY, doubles: 1 } })

    const landing = applyAction(setPlayer(s, 'b', { position: 37 }), { type: 'ROLL_DICE', playerId: 'b' }, () => 0)
    const rent = chronicle(NO_CHRONICLE, landing, act(landing, { type: 'FINISH_MOVE', playerId: 'b' }))
    expect(rent.tallies).toEqual({ a: { ...NO_TALLY, rentIn: 150 }, b: { ...NO_TALLY, rentOut: 150 } })

    const speeding = { ...setPlayer(newGame(), 'a', { position: 20 }), doublesCount: 2 }
    expect(chronicle(NO_CHRONICLE, speeding, roll(speeding, 3, 3)).tallies.a).toMatchObject({ doubles: 1, jailed: 1 })
  })

  it('forgets the oldest lines, never the counts', () => {
    const s = newGame()
    const double = applyAction(s, { type: 'ROLL_DICE', playerId: 'a' }, () => 0)
    let story = NO_CHRONICLE
    for (let i = 0; i < HISTORY_LENGTH + 20; i++) story = chronicle(story, s, double)
    expect(story.entries).toHaveLength(HISTORY_LENGTH)
    expect(story.entries.at(-1)!.id).toBe(HISTORY_LENGTH + 20)
    expect(story.tallies.a.doubles).toBe(HISTORY_LENGTH + 20)
  })
})
