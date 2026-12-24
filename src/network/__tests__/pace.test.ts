import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../../engine/types'
import { DICE_MS, INTRO_MS, isSpotlight, paceOf, SPOTLIGHT_MS } from '../pace'

type Kind = GameEvent['kind']
const news = (...kinds: Kind[]) => kinds.map((kind) => ({ playerId: 'a', kind }) as GameEvent)

describe('pace', () => {
  it.each<[kinds: Kind[], startMs: number[], endMs: number]>([
    [[], [], 0],
    [['START'], [0], INTRO_MS],
    [['ROLL'], [DICE_MS], DICE_MS], // not announced before the dice lie still
    [['ROLL', 'JAIL'], [DICE_MS, DICE_MS], DICE_MS + SPOTLIGHT_MS],
    [['GO', 'TAX'], [0, 0], SPOTLIGHT_MS],
    [['CARD', 'JAIL'], [0, SPOTLIGHT_MS], SPOTLIGHT_MS], // the card has said it all
    [['TAX', 'MONOPOLY', 'MONOPOLY'], [0, SPOTLIGHT_MS, 2 * SPOTLIGHT_MS], 3 * SPOTLIGHT_MS],
    [['BUY', 'RENT', 'BUYOUT'], [0, 0, 0], 0],
  ])('shows %j one after the other', (kinds, startMs, endMs) => {
    expect(paceOf(news(...kinds))).toEqual({ startMs, endMs })
  })

  it('has a card for all that the game does to a player', () => {
    const shown = news('CARD', 'TAX', 'JACKPOT', 'MONOPOLY', 'JAIL', 'BUY', 'RENT', 'GO', 'ROLL', 'START')
    expect(shown.filter((_, i) => isSpotlight(shown, i)).map(({ kind }) => kind)).toEqual([
      'CARD', 'TAX', 'JACKPOT', 'MONOPOLY', 'JAIL',
    ])
  })
})
