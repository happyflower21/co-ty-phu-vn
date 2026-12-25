import { describe, expect, it } from 'vitest'
import { act, draw, edit, landOn, newGame, own, seededRng, setPlayer, skipTurn } from '../../engine/__tests__/helpers'
import { BOARD, OWNABLE_TILES } from '../../engine/boardData'
import { activePlayerId } from '../../engine/reducer'
import type { EndReason, GameAction, GameState } from '../../engine/types'
import { DICE_SETS } from '../../network/protocol'
import { cheerOf, colorGoal, decisionFor, doingOf, needsPanel, offersFor, picksFor, rentRows, situation, steepestToll, tileFacts, tileOffers } from '../tableTalk'

function allOffers(s: GameState, id: string) {
  const decision = decisionFor(s, id)
  return [
    ...offersFor(s, id),
    ...BOARD.flatMap((_, tile) => tileOffers(s, id, tile)),
    ...(decision ? [decision.skip, ...decision.options.filter((o) => o.isAffordable).map((o) => ({ ...o, label: o.rent }))] : []),
  ]
}
const labels = (offers: { label: string }[]) => offers.map(({ label }) => label)

describe('a whole game with nothing but the panels', () => {
  it.each([1, 2, 3])('never leaves the table without a move, nor without words (game %i)', (seed) => {
    const rng = seededRng(seed)
    const seen = new Set<string>()
    let s = newGame(4, { speedMode: true, freeParkingJackpot: true })
    for (let step = 0; step < 2500 && s.phase !== 'GAME_OVER'; step++) {
      seen.add(s.phase)
      const said = s.players.flatMap(({ id }) => [
        situation(s, id),
        doingOf(s, id) ?? '-',
        ...labels(allOffers(s, id)),
        ...(step % 50 ? [] : BOARD.map((_, tile) => tileFacts(s, id, tile))),
      ])
      expect(said.join('\n')).not.toMatch(/^\s*$|undefined|null|NaN|\[object/m)

      if (s.phase === 'MOVING') {
        s = act(s, { type: 'FINISH_MOVE', playerId: activePlayerId(s) }, rng)
        continue
      }
      const waitingFor = s.auction ? s.auction.bidderIds : [activePlayerId(s)]
      const moves = waitingFor.flatMap((playerId) => allOffers(s, playerId).map(({ move }) => ({ ...move, playerId }) as GameAction))
      expect(moves, `${s.phase} ${s.choice}`).not.toHaveLength(0)
      s = act(s, moves[Math.floor(rng() * moves.length)], rng)
    }
    expect([...seen]).toEqual(expect.arrayContaining(['ROLL', 'MOVING', 'ACTION', 'AUCTION', 'END_TURN']))
  })
})

describe('whether a purchase is worth it', () => {
  const THU_DUC = 26

  it('has the prices of Thủ Đức as they are printed, and how many rents pay them back', () => {
    const options = decisionFor(landOn(newGame(), THU_DUC), 'a')!.options
    expect(options.map(({ price, surcharge, rent, payback }) => [price, surcharge, rent, payback])).toEqual([
      [270, 0, '75k', 4],
      [470, 30, '250k', 2],
      [810, 120, '540k', 2],
    ])
  })

  it('counts double rent with the whole color, only what a new house adds, and no festival', () => {
    const paybacks = (s: GameState) => decisionFor(s, 'a')!.options.map(({ payback }) => payback)
    const whole = own(newGame(), 'a', [27, 29])
    expect(paybacks(landOn(whole, THU_DUC))).toEqual([2, 1, 1])
    expect(paybacks(landOn(own(newGame(), 'a', [THU_DUC]), THU_DUC))).toEqual([Math.ceil(170 / (250 - 75))])
    const festive = landOn(own(newGame(), 'b', [THU_DUC], { festivalUntil: 99 }), THU_DUC)
    expect(paybacks(festive)).toEqual(paybacks(landOn(own(newGame(), 'b', [THU_DUC]), THU_DUC)))
  })

  it('names what is still missing of the color, and who has it', () => {
    const s = own(own(newGame(), 'a', [27]), 'b', [29])
    expect(colorGoal(s, 'a', THU_DUC)).toEqual({ color: expect.any(String), missing: ['Cầu Giấy (của B)'] })
    expect(colorGoal(own(s, 'a', [29]), 'a', THU_DUC)!.missing).toEqual([])
    expect(colorGoal(s, 'a', 5), 'a station').toBeNull()
  })

  it('only fears what the next roll can reach, and never land of my own', () => {
    const s = own(setPlayer(newGame(), 'a', { position: 30 }), 'b', [39], { level: 2 })
    expect(steepestToll(s, 'a')).toMatchObject({ place: 'Landmark 81' })
    expect(steepestToll(setPlayer(s, 'a', { position: 5 }), 'a').amount).toBe(0)
    expect(steepestToll(own(s, 'a', [39]), 'a').place).not.toBe('Landmark 81')
  })
})

describe('what the panel offers', () => {
  it('asks the one who landed there whether to buy, and nobody else', () => {
    const s = landOn(newGame(), 9)
    expect(situation(s, 'a')).toBe('Bạn có mua Hải Phòng với giá 120k không?')
    expect(decisionFor(s, 'a')).toMatchObject({
      kind: 'BUY',
      tile: 9,
      cash: 2000,
      options: [
        { level: 0, price: 120, surcharge: 0, rent: '30k', move: { type: 'BUY_PROPERTY', level: 0 }, isAffordable: true },
        { level: 1, price: 190, surcharge: 10, rent: '90k', move: { type: 'BUY_PROPERTY', level: 1 }, isAffordable: true },
        { level: 2, price: 310, surcharge: 40, rent: '200k', move: { type: 'BUY_PROPERTY', level: 2 }, isAffordable: true },
      ],
      skip: { move: { type: 'DECLINE_BUY' }, label: 'Đấu giá' },
    })
    expect(situation(s, 'b')).toBe('A đang tính xem có mua Hải Phòng không.')
    expect([decisionFor(s, 'b'), offersFor(s, 'b')]).toEqual([null, []])
  })

  it('counts a color that a purchase completes, and offers no building where there is none', () => {
    const last = landOn(own(newGame(), 'a', [6, 8]), 9)
    expect(decisionFor(last, 'a')!.options.map(({ rent }) => rent)).toEqual(['60k', '180k', '400k'])
    const company = landOn(own(newGame(), 'a', [12]), 28)
    expect(decisionFor(company, 'a')!.options).toMatchObject([{ level: 0, price: 180, rent: '35k nhân với số nút xúc xắc' }])
  })

  it('offers the next level on a street of one’s own, at the base price', () => {
    const s = landOn(own(newGame(), 'a', [9], { level: 1 }), 9)
    expect(situation(s, 'a')).toBe('Bạn có nâng cấp Hải Phòng không?')
    expect(decisionFor(s, 'a')).toMatchObject({
      kind: 'UPGRADE',
      options: [{ level: 2, price: 90, surcharge: 0, rent: '200k', move: { type: 'BUILD_HOUSE', tile: 9 }, isAffordable: true }],
      skip: { move: { type: 'SKIP_UPGRADE' }, label: 'Bỏ qua' },
    })
    expect([situation(s, 'b'), decisionFor(s, 'b')]).toEqual(['A đang tính xem có nâng cấp Hải Phòng không.', null])
  })

  it('asks whether to take a street over, and says who has it', () => {
    const s = landOn(own(newGame(), 'b', [13], { level: 2 }), 13)
    expect(situation(s, 'a')).toBe('Bạn có mua lại Hội An của B với giá 510k không?')
    expect(decisionFor(s, 'a')).toMatchObject({
      kind: 'BUYOUT',
      tile: 13,
      cash: 1750,
      owner: 'B',
      options: [{ level: 2, price: 510, surcharge: 0, rent: '250k', move: { type: 'BUYOUT_PROPERTY' }, isAffordable: true }],
      skip: { move: { type: 'DECLINE_BUYOUT' }, label: 'Bỏ qua' },
    })
    expect([situation(s, 'b'), decisionFor(s, 'b')]).toEqual(['A đang tính xem có mua lại Hội An của bạn không.', null])
  })

  it('raises bids in small steps and says what they add up to', () => {
    const s = act(act(landOn(newGame(), 9), { type: 'DECLINE_BUY', playerId: 'a' }), { type: 'PLACE_BID', playerId: 'b', amount: 1850 })
    expect(offersFor(s, 'a').map(({ label, detail }) => [label, detail])).toEqual([
      ['+20k', 'Trả 1.87M'],
      ['+50k', 'Trả 1.9M'],
      ['+100k', 'Trả 1.95M'],
      ['Bỏ', undefined],
    ])
  })

  it('tells someone short of money how to get it', () => {
    const s = landOn(setPlayer(newGame(), 'a', { cash: 70 }), 9)
    expect(situation(s, 'a')).toMatch(/^Hải Phòng giá 120k mà bạn chỉ còn 70k/)
    expect(decisionFor(s, 'a')!.options.map(({ isAffordable }) => isAffordable)).toEqual([false, false, false])
    const richer = landOn(setPlayer(newGame(), 'a', { cash: 190 }), 9)
    expect(decisionFor(richer, 'a')!.options.map(({ isAffordable }) => isAffordable)).toEqual([true, true, false])
  })

  it('shows both sides of a trade from where they sit', () => {
    const base = own(own(skipTurn(newGame()), 'b', [9]), 'a', [1])
    const s = edit(base, (d) => {
      d.trade = {
        id: 't',
        fromId: 'b',
        toId: 'a',
        give: { cash: 500, tiles: [9], jailCards: 0 },
        receive: { cash: 0, tiles: [1], jailCards: 0 },
      }
    })
    expect(situation(s, 'a')).toBe('B muốn lấy Lào Cai của bạn, đổi lại đưa bạn 500k + Hải Phòng.')
    expect(labels(offersFor(s, 'a'))).toEqual(['Đồng ý', 'Từ chối'])
    expect(situation(s, 'b')).toBe('Đang đợi A trả lời đề nghị của bạn.')
    expect(labels(offersFor(s, 'b'))).toContain('Rút lại đề nghị')
    expect(situation(s, 'c')).toBe('B đang hỏi đổi đất với A.')
  })

  it('lets a card be played on the right tiles only', () => {
    const s = own(own(newGame(), 'a', [9]), 'b', [11])
    const festival = draw(s, 'CHANCE', ({ kind }) => kind === 'FESTIVAL')
    expect(labels(tileOffers(festival, 'a', 9))).toContain('Mở lễ hội ở đây')
    expect(labels(tileOffers(festival, 'a', 11))).not.toContain('Mở lễ hội ở đây')
    const blackout = draw(s, 'CHANCE', ({ kind }) => kind === 'BLACKOUT')
    expect(labels(tileOffers(blackout, 'a', 11))).toContain('Cúp điện ô này')
    expect(labels(tileOffers(blackout, 'a', 9))).not.toContain('Cúp điện ô này')
  })
})

describe('what everybody else is waiting for', () => {
  it('says who gets how much out of a debt', () => {
    const short = landOn(setPlayer(own(newGame(), 'b', [39]), 'a', { cash: 10 }), 39)
    expect([doingOf(short, 'b'), doingOf(short, 'c')]).toEqual(['đang xoay 150k trả bạn', 'đang xoay 150k trả B'])
    const taxed = landOn(own(setPlayer(newGame(), 'a', { cash: 10 }), 'a', [39]), 38)
    expect(doingOf(taxed, 'b')).toBe('đang xoay 150k trả ngân hàng')
  })
})

describe('who has to look at the bottom of the screen', () => {
  const base = newGame()
  const with_ = (change: (d: GameState) => void) => edit(base, change)
  it.each<[string, GameState, string[]]>([
    ['nobody for a roll', base, []],
    ['nobody for a purchase, which has a panel of its own', landOn(base, 9), []],
    ['everybody at an auction', act(landOn(base, 9), { type: 'DECLINE_BUY', playerId: 'a' }), ['a', 'b', 'c', 'd']],
    ['who has to choose a tile', draw(own(base, 'a', [9]), 'CHANCE', ({ kind }) => kind === 'FESTIVAL'), ['a']],
    ['who is in debt', landOn(setPlayer(own(base, 'b', [39]), 'a', { cash: 10 }), 39), ['a']],
    [
      'both sides of a trade',
      with_((d) => {
        const nothing = { cash: 0, tiles: [], jailCards: 0 }
        d.trade = { id: 't', fromId: 'a', toId: 'c', give: nothing, receive: nothing }
      }),
      ['a', 'c'],
    ],
  ])('%s', (_, s, expected) => {
    expect(s.players.map(({ id }) => id).filter((id) => needsPanel(s, id))).toEqual(expected)
  })
})

describe('the tiles that can be picked on the board', () => {
  const land = own(own(newGame(), 'a', [6, 8, 11]), 'b', [9])
  const table = edit(land, (d) => {
    d.properties[6].level = 2
    d.properties[11].mortgaged = true
  })
  const mine = (s: GameState, id = 'a', isRaising = false) => {
    const picks = picksFor(s, id, isRaising)
    return picks && [...picks].map(([tile, pick]) => [tile, pick?.isSale ?? null, pick?.gain ?? null])
  }
  const MONEY = [[6, true, '+50k'], [8, false, '+50k']]

  it('raise money for a debt, or whenever their owner wants to', () => {
    const broke = landOn(setPlayer(own(table, 'b', [39], { level: 3 }), 'a', { cash: 10 }), 39)
    expect(broke.phase).toBe('DEBT_RESOLUTION')
    expect([mine(broke), mine(broke, 'b'), mine(broke, 'b', true)]).toEqual([MONEY, null, null])
    const idle = edit(table, (d) => void Object.assign(d, { phase: 'END_TURN', canRoll: false }))
    expect([mine(idle), mine(idle, 'a', true), mine(idle, 'b', true)]).toEqual([null, MONEY, null])
  })

  it('are those that a card can do something to', () => {
    const festival = draw(table, 'CHANCE', ({ kind }) => kind === 'FESTIVAL')
    const blackout = draw(table, 'CHANCE', ({ kind }) => kind === 'BLACKOUT')
    expect([mine(festival), mine(festival, 'b')]).toEqual([[[6, null, null], [8, null, null]], null])
    expect([mine(blackout), mine(blackout, 'b')]).toEqual([[[9, null, null]], null])
  })
})

describe('what hangs below the sum of the dice', () => {
  const cheers = (sum: number, isDouble: boolean) => DICE_SETS.map((set) => cheerOf(set, sum, isDouble))

  it('is nothing for an ordinary throw, and a double with every set', () => {
    expect(DICE_SETS).toEqual(['CREAM', 'CERAMIC', 'WOOD', 'DRAGON'])
    expect(cheers(7, false)).toEqual([null, null, null, null])
    expect(cheers(4, true)).toEqual(['ĐỔ ĐÔI!', 'ĐỔ ĐÔI', 'ĐỔ ĐÔI', 'ĐỔ ĐÔI!'])
  })

  it('praises a high throw with the two finest sets, and never calls it a double when it is none', () => {
    for (const sum of [10, 11]) expect(cheers(sum, false)).toEqual([null, null, 'ĐIỂM CAO', 'ĐIỂM CAO'])
    expect(cheers(12, true)).toEqual(['ĐỔ ĐÔI!', 'ĐỔ ĐÔI', 'ĐỔ ĐÔI', '12 · CỰC PHẨM'])
  })
})

describe('the end', () => {
  it.each<[EndReason, winnerId: string, expected: string]>([
    ['TRIPLE_MONOPOLY', 'a', 'Bạn thắng cuộc vì gom trọn 3 nhóm màu!'],
    ['BANKRUPTCY', 'b', 'B thắng cuộc, mọi đối thủ đã phá sản!'],
    ['TIME_UP', 'b', 'Hết giờ! B giàu nhất bàn nên thắng cuộc.'],
  ])('says who has won by %s', (endReason, winnerId, expected) => {
    expect(situation(edit(newGame(), (d) => void Object.assign(d, { phase: 'GAME_OVER', endReason, winnerId })), 'a')).toBe(expected)
  })
})

describe('what a tile says', () => {
  const s = own(newGame(), 'b', [6, 8, 9])
  it.each<[string, (d: GameState) => void, RegExp]>([
    ['for sale', (d) => void (d.properties[9].ownerId = null), /^Giá 120k, chưa có chủ\.$/],
    ['bare land', () => {}, /^Đất của B\. Tiền thuê 60k\.$/],
    ['a villa', (d) => void (d.properties[9].level = 2), /^Đất của B, có biệt thự\. Tiền thuê 400k\.$/],
    ['a hotel', (d) => void (d.properties[9].level = 3), /^Đất của B, có khách sạn\. Tiền thuê 760k\.$/],
    ['mortgaged', (d) => void (d.properties[9].mortgaged = true), /đang thế chấp nên không thu tiền thuê/],
    ['blacked out', (d) => void (d.properties[9].blackoutUntil = d.turn), /đang cúp điện nên không thu được tiền thuê/],
    ['in festival', (d) => void (d.properties[9].festivalUntil = d.turn), /Đang lễ hội, đã tính gấp đôi\.$/],
  ])('%s', (_, change, expected) => {
    expect(tileFacts(edit(s, change), 'a', 9)).toMatch(expected)
  })

  it('names the rate of a company instead of a rent that depends on the dice', () => {
    expect(tileFacts(own(s, 'b', [12]), 'b', 12)).toBe('Đất của bạn. Tiền thuê 15k nhân với số nút xúc xắc.')
    expect(tileFacts(own(s, 'b', [12, 28]), 'a', 12)).toBe('Đất của B. Tiền thuê 35k nhân với số nút xúc xắc.')
  })

  it('prints four rents on a deed, doubled for a monopoly, and marks the one that counts', () => {
    const rows = (state: GameState, tile: number) => rentRows(state, tile).map(({ label, rent, isCurrent }) => `${label} ${rent}${isCurrent ? ' <' : ''}`)
    expect(rows(newGame(), 9)).toEqual(['Đất trống 30k', 'Cấp 1 Nhà 90k', 'Cấp 2 Biệt thự 200k', 'Cấp 3 Khách sạn 380k'])
    expect(rows(edit(s, (d) => void (d.properties[9].level = 1)), 9)).toEqual(['Đất trống 60k', 'Cấp 1 Nhà 180k <', 'Cấp 2 Biệt thự 400k', 'Cấp 3 Khách sạn 760k'])
    expect(rows(own(s, 'b', [5, 15]), 25)).toEqual(['Có 1 ga 50k', 'Có 2 ga 100k', 'Có 3 ga 200k', 'Có 4 ga 400k'])
    expect(rows(own(s, 'b', [5, 15]), 5)[1]).toBe('Có 2 ga 100k <')
    expect(rows(own(s, 'b', [12]), 12)).toEqual(['Có 1 công ty 15k × số nút <', 'Có 2 công ty 35k × số nút'])
  })

  it('has something to say about all forty', () => {
    expect(BOARD.map((_, i) => tileFacts(s, 'a', i)).filter((text) => text.length < 10)).toEqual([])
    expect(OWNABLE_TILES).toHaveLength(28)
  })
})
