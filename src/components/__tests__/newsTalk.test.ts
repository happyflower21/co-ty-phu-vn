import { describe, expect, it } from 'vitest'
import { newGame, seededRng } from '../../engine/__tests__/helpers'
import { decideBotAction } from '../../engine/botAI'
import { CARDS } from '../../engine/cardsData'
import { applyAction } from '../../engine/reducer'
import type { GameEvent, GameState } from '../../engine/types'
import { isSpotlight } from '../../network/pace'
import { headlineOf, spotlightOf, whoseNews } from '../newsTalk'

const table = newGame()
const playerId = 'b'

describe('the bar at the top', () => {
  it('reports a festival card draw without claiming an effect on an empty portfolio', () => {
    const cardId = CARDS.find((card) => card.effect.kind === 'FESTIVAL')!.id
    expect(headlineOf({ playerId, kind: 'CARD', cardId, amount: 0 }, table, playerId)).toBe('rút thẻ Lễ Hội')
  })

  it('has words for all that happens in games of bots, and a card for all that gets one', () => {
    const seen = new Set<string>()
    const listen = (s: GameState) =>
      s.news.forEach((event, i) => {
        seen.add(event.kind)
        const card = spotlightOf(event, s.news[i - 1], s, 'a')
        const said = [headlineOf(event, s, 'a'), whoseNews(event, s, 'a') ?? '-', ...Object.values(card ?? {}).map((text) => text ?? '-')]
        expect(said.join('\n')).not.toMatch(/^\s*$|undefined|null|NaN|\[object/m)
        if (isSpotlight(s.news, i)) expect(card, event.kind).not.toBeNull()
      })

    for (let seed = 1; seed <= 12; seed++) {
      const rng = seededRng(seed)
      let s = newGame(4, { freeParkingJackpot: true }, ['AGGRESSIVE', 'TRADER', 'CAUTIOUS', 'TRADER'])
      listen(s)
      while (s.phase !== 'GAME_OVER') {
        const ids = s.trade ? [s.trade.toId] : s.players.map(({ id }) => id)
        s = applyAction(s, ids.map((id) => decideBotAction(s, id)).find((action) => action !== null)!, rng)
        listen(s)
      }
    }
    // Bots leave no land unsold, so that one is below.
    expect([...seen].sort()).toEqual([
      'BANKRUPT', 'BLACKOUT', 'BUILD', 'BUY', 'BUYOUT', 'CARD', 'FESTIVAL', 'FREED', 'GO', 'JACKPOT', 'JAIL',
      'MONOPOLY', 'MORTGAGE', 'RENT', 'ROLL', 'SELL', 'START', 'TAX', 'TRADE', 'UNMORTGAGE',
    ])
  })

  it.each<[string, GameEvent]>([
    ['6 ĐỔ ĐÔI', { playerId, kind: 'ROLL', dice: [3, 3] }],
    ['7', { playerId, kind: 'ROLL', dice: [3, 4] }],
    ['Lùi lại 3 ô', { playerId, kind: 'CARD', cardId: 'CHANCE-7', amount: 0 }],
    ['Hải Phòng -120k', { playerId, kind: 'BUY', tile: 9, level: 0, amount: 120 }],
    ['Hải Phòng Cấp 2 -310k', { playerId, kind: 'BUY', tile: 9, level: 2, amount: 310 }],
    ['Mua lại Hội An -510k', { playerId, kind: 'BUYOUT', tile: 13, toId: 'b', amount: 510 }],
    ['Hội An chưa ai mua', { playerId, kind: 'UNSOLD', tile: 13 }],
    ['chỉnh tiền của B', { playerId, kind: 'ADMIN', action: 'ADMIN_SET_CASH' }],
  ])('keeps it short: %s', (expected, event) => {
    expect(headlineOf(event, table, 'a')).toBe(expected)
  })

  it('never passes off what the host has done from the dashboard as a move of the player', () => {
    const event: GameEvent = { playerId, kind: 'ADMIN', action: 'ADMIN_SET_CASH' }
    expect(`${whoseNews(event, table, 'b')} ${headlineOf(event, table, 'b')}`).toBe('Admin chỉnh tiền của bạn')
  })
})

describe('the card in the middle', () => {
  it.each(CARDS.map((card) => [card.id, card] as const))('tells the story of %s in whole sentences, apart from the result', (_, card) => {
    const { story, result, who } = spotlightOf({ playerId, kind: 'CARD', cardId: card.id, amount: -60 }, undefined, table, 'a')!
    expect(card.text.startsWith(story!)).toBe(true)
    expect(story).toMatch(/[.!?]$/)
    expect(story).not.toContain('Chọn 1 ô')
    expect(result.length).toBeLessThan(32)
    expect(who).toMatch(/^B rút thẻ (Cơ Hội|Khí Vận)$/)
  })

  it('knows why somebody goes to jail', () => {
    const reason = (before: GameEvent | undefined, myId: string) => spotlightOf({ playerId, kind: 'JAIL' }, before, table, myId)!.who
    expect(reason({ playerId, kind: 'ROLL', dice: [2, 2] }, 'b')).toBe('Bạn đổ đôi 3 lần liên tiếp')
    expect(reason({ playerId, kind: 'ADMIN', action: 'ADMIN_SET_JAIL' }, 'b')).toBe('Admin tống bạn vào tù')
    expect(reason(undefined, 'a')).toBe('B dừng đúng ô Vào Tù')
  })
})
