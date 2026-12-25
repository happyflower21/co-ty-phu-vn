import { describe, expect, it } from 'vitest'
import { act, edit, newGame, own, setPlayer, skipTurn, SURVIVAL } from '../../engine/__tests__/helpers'
import type { GameState } from '../../engine/types'
import { canPropose, consequencesOf, draftError, isDraftOpen, NOTHING, sideValue, tilesInPlay, type Draft, type Terms } from '../tradeTalk'

const [LAO_CAI, HA_GIANG, HOAN_KIEM, LANDMARK] = [1, 3, 37, 39]
const LIGHT_BLUE = [6, 8, 9]
const swap = (mine: number[], theirs: number[]): Terms => ({ give: { ...NOTHING, tiles: mine }, receive: { ...NOTHING, tiles: theirs } })
const draftOf = (terms: Terms, turn = 1): Draft => ({ toId: 'b', terms, counterTo: null, turn })
const said = (s: GameState, terms: Terms) => consequencesOf(s, 'a', 'b', terms).map(({ tone, text }) => `${tone} ${text}`)

describe('what an exchange leads to', () => {
  const s = own(own(newGame(), 'a', [LAO_CAI, HOAN_KIEM]), 'b', [HA_GIANG, LANDMARK])

  it('is worth the prices on the deeds, the cash, and the fine that each card saves', () => {
    expect(sideValue(NOTHING)).toBe(0)
    expect(sideValue({ cash: 100, tiles: [HA_GIANG, LANDMARK], jailCards: 2 })).toBe(100 + 80 + 550 + 200)
  })

  it('warns of a color for the other one, and tells of one for me', () => {
    expect(said(s, swap([HOAN_KIEM], []))).toEqual([expect.stringMatching(/^WARNING B sẽ trọn nhóm /)])
    expect(said(s, swap([], [HA_GIANG]))).toEqual([expect.stringMatching(/^GOOD Bạn sẽ trọn nhóm Nâu/)])
    expect(said(s, swap([LAO_CAI], [LANDMARK]))).toHaveLength(2)
    expect(said(s, { give: { ...NOTHING, cash: 5 }, receive: NOTHING })).toEqual([])
  })

  it('warns of breaking up a color of my own', () => {
    expect(said(own(s, 'a', [HA_GIANG]), swap([LAO_CAI], [LANDMARK]))).toContainEqual('WARNING Bạn sẽ mất nhóm Nâu đang trọn.')
  })

  it('raises the alarm when it would win the game for the other one, unless colors do not win it', () => {
    const last = own(s, 'b', [LAO_CAI, HA_GIANG, ...LIGHT_BLUE])
    expect(said(last, swap([HOAN_KIEM], []))).toEqual([expect.stringMatching(/^ALARM .*thắng ngay!$/)])
    const survival = { ...last, rules: { ...last.rules, ...SURVIVAL } }
    expect(said(survival, swap([HOAN_KIEM], []))).toEqual([expect.stringMatching(/^WARNING /)])
    const mine = own(s, 'a', [LAO_CAI, HA_GIANG, ...LIGHT_BLUE])
    expect(said(mine, swap([], [LANDMARK]))).toEqual([expect.stringMatching(/^GOOD .*thắng ngay!$/)])
  })

  it('leaves the game that it looks at alone', () => {
    const before = structuredClone(s)
    consequencesOf(s, 'a', 'b', swap([HOAN_KIEM], [HA_GIANG]))
    expect(s).toEqual(before)
  })
})

describe('a draft', () => {
  const s = own(own(newGame(), 'a', [LAO_CAI]), 'b', [LANDMARK])
  const terms = swap([LAO_CAI], [LANDMARK])

  it('can be sent by whoever is on turn, for what the two of them really have', () => {
    expect(canPropose(s, 'a')).toBe(true)
    expect(canPropose(s, 'b')).toBe(false)
    expect(draftError(s, 'a', draftOf(terms))).toBeNull()
    expect(draftError(s, 'a', draftOf(swap([HA_GIANG], [])))).toEqual(expect.any(String))
    expect(draftError(setPlayer(s, 'b', { cash: 10 }), 'a', draftOf({ give: NOTHING, receive: { ...NOTHING, cash: 11 } }))).toEqual(expect.any(String))
    expect(draftError(own(s, 'c', [LANDMARK]), 'a', draftOf(terms)), 'sold meanwhile').toEqual(expect.any(String))
  })

  it('is dropped with the turn, and there are only so many offers in one', () => {
    expect(isDraftOpen(s, 'a', draftOf(terms))).toBe(true)
    expect(isDraftOpen(skipTurn(s), 'a', draftOf(terms))).toBe(false)
    expect(canPropose({ ...s, tradesThisTurn: 5 }, 'a')).toBe(false)
  })

  it('of a counter-offer lasts for as long as the offer that it answers', () => {
    const offered = act(s, { type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b', ...terms })
    const counter: Draft = { toId: 'a', terms: swap([LANDMARK], [LAO_CAI]), counterTo: offered.trade!.id, turn: 1 }
    expect(isDraftOpen(offered, 'b', counter)).toBe(true)
    expect(isDraftOpen(offered, 'a', counter), 'not for the one who has asked').toBe(false)
    const withdrawn = act(offered, { type: 'RESPOND_TRADE', playerId: 'a', tradeId: offered.trade!.id, accept: false })
    expect(isDraftOpen(withdrawn, 'b', counter)).toBe(false)
  })

  it('lights up all the tiles that it is about', () => {
    expect([...tilesInPlay(terms)!.keys()]).toEqual([LAO_CAI, LANDMARK])
    expect(tilesInPlay({ give: { ...NOTHING, cash: 50 }, receive: NOTHING })).toBeNull()
  })

  it('cannot go to somebody who is out of the game', () => {
    const alone = edit(newGame(2), (d) => void Object.assign(d.players[1], { bankrupt: true }))
    expect(canPropose(alone, 'a')).toBe(false)
  })
})
