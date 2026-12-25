import { describe, expect, it } from 'vitest'
import { newGame, seededRng } from '../../engine/__tests__/helpers'
import { decideBotAction } from '../../engine/botAI'
import { chronicle, NO_CHRONICLE, type Entry } from '../../engine/chronicle'
import { applyAction, tradeAnswererId } from '../../engine/reducer'
import type { GameEvent } from '../../engine/types'
import { lineOf, pickLines, topicOf } from '../historyTalk'

const table = newGame()
const none = { cash: 0, tiles: [], jailCards: 0 }
const entries: Entry[] = [
  { playerId: 'a', kind: 'ROLL', dice: [3, 4] },
  { playerId: 'a', kind: 'BUY', tile: 9, level: 0, amount: 120 },
  { playerId: 'b', kind: 'RENT', toId: 'a', tile: 9, amount: 30 },
  { playerId: 'c', kind: 'BUY', tile: 39, level: 0, amount: 90 },
  { playerId: 'c', kind: 'TRADE', toId: 'b' },
].map((event, i) => ({ id: i + 1, turn: i + 1, event: event as GameEvent }))
entries[3].isAuction = true
entries[4].deal = { give: { ...none, cash: 70 }, receive: { ...none, tiles: [9] } }

describe('the history', () => {
  it('puts into words who, what and for how much', () => {
    expect(entries.map((entry) => lineOf(entry, table, 'a'))).toEqual([
      'Đổ 3 + 4 = 7',
      'Mua Hải Phòng -120k',
      expect.stringMatching(/Hải Phòng.*30k, trả cho bạn$/),
      'Trúng đấu giá Landmark 81 -90k',
      expect.stringMatching(/: đưa 70k.*, nhận .*Hải Phòng/),
    ])
  })

  it('shows the latest first, by player and by topic', () => {
    const ids = (playerId: string, topic: Parameters<typeof pickLines>[2]) => pickLines(entries, playerId, topic).map(({ id }) => id)
    expect(ids('', '')).toEqual([5, 4, 3, 2, 1])
    expect(ids('b', ''), 'on either side').toEqual([5, 3])
    expect(ids('', 'LAND')).toEqual([2])
    expect(ids('', 'AUCTION')).toEqual([4])
    expect(ids('a', 'RENT')).toEqual([3])
  })

  it('has words and a topic for all that happens in games of bots', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const rng = seededRng(seed)
      let s = newGame(4, {}, ['AGGRESSIVE', 'TRADER', 'CAUTIOUS', 'TRADER'])
      let story = NO_CHRONICLE
      while (s.phase !== 'GAME_OVER') {
        const ids = s.trade ? [tradeAnswererId(s.trade)] : s.players.map(({ id }) => id)
        const next = applyAction(s, ids.map((id) => decideBotAction(s, id)).find((action) => action !== null)!, rng)
        story = chronicle(story, s, next)
        s = next
        const last = story.entries.at(-1)
        if (last) expect(`${topicOf(last)} ${lineOf(last, s, 'a')}`).toMatch(/^[A-Z]+ (?!.*(undefined|null|NaN|\[object)).+/)
      }
    }
  })
})
