import { describe, expect, it } from 'vitest'
import type { DiceSet, GameEvent } from '../../engine/types'
import { DICE_MS } from '../../network/pace'
import { soundsOf } from '../useSoundtrack'

const heard = (event: GameEvent, myId = 'a') => soundsOf(event, myId, 'CREAM').map(([sound]) => sound)

describe('the sound of an event', () => {
  it('is coins for whoever gets the rent, and paying for everybody else', () => {
    const rent: GameEvent = { kind: 'RENT', playerId: 'a', toId: 'b', tile: 1, amount: 15 }
    expect(heard(rent, 'b')).toEqual(['COIN'])
    expect(heard(rent, 'a')).toEqual(['PAY'])
    expect(heard(rent, 'c')).toEqual(['PAY'])
  })

  it('tells good cards from bad ones, once they have been turned over', () => {
    const card = (amount: number): GameEvent => ({ kind: 'CARD', playerId: 'a', cardId: 'CHANCE-1', amount })
    expect(heard(card(100))).toEqual(['PAPER', 'COIN'])
    expect(heard(card(-100))).toEqual(['PAPER', 'PAY'])
    expect(heard(card(0))).toEqual(['PAPER'])
  })

  it('starts with the throw of the dice, which is over by the time that the roll is news', () => {
    expect(soundsOf({ kind: 'ROLL', playerId: 'a', dice: [3, 4] }, 'a', 'CERAMIC')).toEqual([['DICE_CERAMIC', -DICE_MS]])
  })

  it('has a bell for a double, but not before the dice lie still', () => {
    const double: GameEvent = { kind: 'ROLL', playerId: 'b', dice: [4, 4] }
    expect(soundsOf(double, 'a', 'WOOD')).toEqual([['DICE_WOOD', -DICE_MS], ['BELL', 0]])
  })

  it('beats the drum for a double or a ten with the royal dice, and with no others', () => {
    const drums = (dice: [number, number], set: DiceSet) =>
      soundsOf({ kind: 'ROLL', playerId: 'b', dice }, 'a', set).some(([sound]) => sound === 'DRUM')
    expect([[1, 1], [4, 6], [5, 6], [4, 5]].map((dice) => drums(dice as [number, number], 'DRAGON'))).toEqual([true, true, true, false])
    expect(drums([6, 6], 'CREAM')).toBe(false)
  })
})
