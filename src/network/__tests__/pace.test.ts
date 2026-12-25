import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../../engine/types'
import { clockText, DEAL_MS, DICE_MS, INTRO_MS, isSpotlight, matchSeconds, paceOf, SPOTLIGHT_MS } from '../pace'

type Kind = GameEvent['kind']
const news = (...kinds: Kind[]) => kinds.map((kind) => ({ playerId: 'a', kind }) as GameEvent)

describe('the clock of the match', () => {
  it.each<[sinceMs: number, limitSec: number | null, shown: string]>([
    [-3000, 900, '15:00'], // the curtain is still closed
    [0, 900, '15:00'],
    [1, 900, '15:00'],
    [1000, 900, '14:59'],
    [899_001, 900, '0:01'],
    [900_000, 900, '0:00'],
    [999_000, 900, '0:00'], // the host is late
    [-3000, null, '0:00'],
    [999, null, '0:00'],
    [65_000, null, '1:05'],
    [3_600_000, null, '60:00'],
  ])('%i ms after the start of a game of %j seconds shows %s', (sinceMs, limitSec, shown) => {
    expect(clockText(matchSeconds(5000, limitSec, 5000 + sinceMs))).toBe(shown)
  })
})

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
    [['TRADE', 'MONOPOLY'], [0, DEAL_MS], DEAL_MS + SPOTLIGHT_MS], // the contract is sealed first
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
