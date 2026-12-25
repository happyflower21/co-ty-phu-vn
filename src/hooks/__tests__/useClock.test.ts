import { describe, expect, it } from 'vitest'
import { newGame, SURVIVAL } from '../../engine/__tests__/helpers'
import { isTense } from '../useClock'

const colors = (most: number) => (id: string) => (id === 'b' ? most : 0)

describe('a match gets tense', () => {
  it('in its last two minutes, unless it has no end', () => {
    expect(isTense(newGame(2), 0, 779_000, colors(0))).toBe(false)
    expect(isTense(newGame(2), 0, 781_000, colors(0))).toBe(true)
    expect(isTense(newGame(2, SURVIVAL), 0, 9_000_000, colors(2))).toBe(false)
  })

  it('as soon as somebody who is still playing is one color short, and not after the end', () => {
    const game = newGame(2)
    expect(isTense(game, 0, 0, colors(1))).toBe(false)
    expect(isTense(game, 0, 0, colors(2))).toBe(true)
    const [a, b] = game.players
    expect(isTense({ ...game, players: [a, { ...b, bankrupt: true }] }, 0, 0, colors(2))).toBe(false)
    expect(isTense({ ...game, phase: 'GAME_OVER' }, 0, 781_000, colors(2))).toBe(false)
  })
})
