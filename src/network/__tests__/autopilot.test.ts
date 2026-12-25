import { describe, expect, it } from 'vitest'
import { edit, landOn, newGame, own, setPlayer } from '../../engine/__tests__/helpers'
import { getActionError } from '../../engine/reducer'
import { timeoutMove } from '../autopilot'

describe('letting the clock run out', () => {
  it('passes up a purchase', () => {
    expect(timeoutMove(landOn(newGame(), 6))).toEqual({ type: 'DECLINE_BUY', playerId: 'a' })
  })

  it('pays a debt first, even if a purchase is still to be decided', () => {
    // Only an admin can put somebody into debt who is still thinking about a purchase.
    const thinking = landOn(own(setPlayer(newGame(), 'a', { cash: 0 }), 'a', [39]), 6)
    const debts = [{ debtorId: 'a', creditorId: null, amount: 150 }]
    const s = edit(thinking, (d) => void Object.assign(d, { phase: 'DEBT_RESOLUTION', debts }))
    expect(timeoutMove(s)).toEqual({ type: 'MORTGAGE', playerId: 'a', tile: 39 })
    expect(getActionError(s, timeoutMove(s))).toBeNull()
  })
})
