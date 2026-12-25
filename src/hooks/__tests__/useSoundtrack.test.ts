import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../../engine/types'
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
    expect(soundsOf(double, 'a', 'DRAGON')).toEqual([['DICE_DRAGON', -DICE_MS], ['BELL', 0]])
  })
})
