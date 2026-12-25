import { describe, expect, it } from 'vitest'
import { edit, newGame, own } from '../../engine/__tests__/helpers'
import type { GameState, PropertyState } from '../../engine/types'
import { faceOf } from '../print'

describe('the card of a tile', () => {
  const fresh = newGame(2)
  const with1And3 = (patch: Partial<PropertyState> = {}) => own(own(fresh, 'a', [1, 3]), 'a', [1], patch)

  it.each<[what: string, state: GameState, tile: number, rent: string, look: string]>([
    ['plain land', own(fresh, 'a', [1]), 1, '15k', 'OPEN'],
    ['a hotel', own(fresh, 'a', [39], { level: 3 }), 39, '1.79M', 'OPEN'],
    ['a complete color', with1And3(), 1, '30k', 'OPEN'],
    ['a festival', with1And3({ festivalUntil: fresh.turn }), 1, '60k', 'FESTIVAL'],
    ['a festival that is over', with1And3({ festivalUntil: fresh.turn - 1 }), 1, '30k', 'OPEN'],
    ['a blackout', with1And3({ blackoutUntil: fresh.turn }), 1, '0', 'BLACKOUT'],
    ['a blackout during a festival', with1And3({ blackoutUntil: fresh.turn, festivalUntil: 99 }), 1, '0', 'BLACKOUT'],
    ['a mortgage', own(fresh, 'a', [1], { mortgaged: true, festivalUntil: 99 }), 1, '0', 'MORTGAGED'],
    ['the second of two stations', own(fresh, 'a', [5, 15]), 15, '100k', 'OPEN'],
    // By the pips of the next roll, whatever the last one was.
    ['a company', edit(own(fresh, 'a', [12]), (s) => void (s.dice = [6, 6])), 12, '15k/nút', 'OPEN'],
    ['both companies', own(fresh, 'a', [12, 28]), 28, '35k/nút', 'OPEN'],
  ])('says what %s costs a visitor', (_, state, tile, rent, look) => {
    expect(faceOf(state, tile)).toEqual({ owner: 'PHO', rent, state: look })
  })

  it('shows the price again once nobody owns it', () => {
    expect([1, 5, 12].map((tile) => faceOf(fresh, tile))).toEqual([null, null, null])
  })
})
