import { expect, it } from 'vitest'
import { edit, newGame, own } from '../../engine/__tests__/helpers'
import type { GameState } from '../../engine/types'
import { situation } from '../tableTalk'

it('only suggests legal building and mortgage actions at the end of a turn', () => {
  const end = edit(newGame(), (draft) => { draft.phase = 'END_TURN' })
  const hints = (state: GameState) => {
    const text = situation(state, 'a').toLowerCase()
    return [text.includes('xây'), text.includes('thế chấp')]
  }
  expect(hints(own(end, 'a', [5]))).toEqual([false, true])
  expect(hints(own(end, 'a', [9]))).toEqual([false, true])
  expect(hints(own(end, 'a', [9], { mortgaged: true }))).toEqual([false, false])
  expect(hints(own(end, 'a', [6, 8, 9]))).toEqual([true, true])
  expect(hints(own(end, 'a', [6, 8, 9], { level: 1 }))).toEqual([true, false])
})
