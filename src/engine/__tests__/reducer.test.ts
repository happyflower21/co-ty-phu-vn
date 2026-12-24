import { describe, expect, it } from 'vitest'
import { BOARD, deedAt, OWNABLE_TILES, setOf } from '../boardData'
import { CARDS } from '../cardsData'
import { applyAction, createLobby, getActionError, getRent } from '../reducer'
import type { DeckKind, GameAction, GameState, Phase, TradeSide } from '../types'
import {
  act,
  brokenInvariants,
  cardId,
  current,
  draw,
  edit,
  expectRefused,
  landOn,
  newGame,
  NO_RULES,
  own,
  player,
  roll,
  seats,
  seededRng,
  setPlayer,
  skipTurn,
} from './helpers'

const LANDMARK = 39 // 4M, rent 500, same set as tile 37 (3.5M)

const cash = (s: GameState, id: string) => player(s, id).cash

const EMPTY: TradeSide = { cash: 0, tiles: [], jailCards: 0 }

/** One of each action, with a payload that makes sense for tile 39. */
const oneOfEach = (playerId: string): GameAction[] => [
  { type: 'START_GAME', playerId },
  { type: 'ROLL_DICE', playerId },
  { type: 'FINISH_MOVE', playerId },
  { type: 'BUY_PROPERTY', playerId },
  { type: 'DECLINE_BUY', playerId },
  { type: 'PLACE_BID', playerId, amount: 1000 },
  { type: 'PASS_BID', playerId },
  { type: 'RESOLVE_AUCTION', playerId, bidCount: 0 },
  { type: 'BUILD_HOUSE', playerId, tile: LANDMARK },
  { type: 'SELL_HOUSE', playerId, tile: LANDMARK },
  { type: 'MORTGAGE', playerId, tile: LANDMARK },
  { type: 'UNMORTGAGE', playerId, tile: LANDMARK },
  { type: 'PROPOSE_TRADE', playerId, toId: 'a', give: { ...EMPTY, cash: 100 }, receive: EMPTY },
  { type: 'RESPOND_TRADE', playerId, tradeId: '1-1', accept: true },
  { type: 'PAY_JAIL_FINE', playerId },
  { type: 'USE_JAIL_CARD', playerId },
  { type: 'APPLY_FESTIVAL', playerId, tile: LANDMARK },
  { type: 'APPLY_BLACKOUT', playerId, tile: LANDMARK },
  { type: 'DECLARE_BANKRUPTCY', playerId },
  { type: 'END_TURN', playerId },
]

describe('board and card data', () => {
  it('has the 40 tiles of the spec, in order', () => {
    const streets = BOARD.flatMap((t, i) => (t.kind === 'STREET' ? [[i, t.name, t.price]] : []))
    expect(BOARD).toHaveLength(40)
    expect(streets).toEqual([
      [1, 'Lào Cai', 600], [3, 'Hà Giang', 600],
      [6, 'Ninh Bình', 1000], [8, 'Hạ Long', 1000], [9, 'Hải Phòng', 1200],
      [11, 'Huế', 1400], [13, 'Hội An', 1400], [14, 'Đà Nẵng', 1600],
      [16, 'Quy Nhơn', 1800], [18, 'Nha Trang', 1800], [19, 'Đà Lạt', 2000],
      [21, 'Cần Thơ', 2200], [23, 'Vũng Tàu', 2200], [24, 'Phú Quốc', 2400],
      [26, 'Thủ Đức', 2600], [27, 'Thảo Điền', 2600], [29, 'Cầu Giấy', 2800],
      [31, 'Tây Hồ', 3000], [32, 'Phố đi bộ Nguyễn Huệ', 3000], [34, 'Chợ Bến Thành', 3200],
      [37, 'Hồ Hoàn Kiếm', 3500], [39, 'Landmark 81', 4000],
    ])
    const at = (kind: string) => BOARD.flatMap((t, i) => (t.kind === kind ? [i] : []))
    expect(at('STATION')).toEqual([5, 15, 25, 35])
    expect(at('UTILITY')).toEqual([12, 28])
    expect(at('CHANCE')).toEqual([7, 22, 36])
    expect(at('FORTUNE')).toEqual([2, 17, 33])
    expect(['GO', 'JAIL', 'FREE_PARKING', 'GO_TO_JAIL'].map((kind) => at(kind))).toEqual([[0], [10], [20], [30]])
    expect([BOARD[4], BOARD[38]]).toMatchObject([{ amount: 2000 }, { amount: 1000 }])
    expect([deedAt(5).price, deedAt(12).price]).toEqual([2000, 1500])
  })

  it('charges more for every extra house, and splits sets into 2 or 3 streets', () => {
    for (const tile of BOARD) {
      if (tile.kind !== 'STREET') continue
      expect([...tile.rents].sort((a, b) => a - b)).toEqual(tile.rents)
      expect(new Set(tile.rents).size).toBe(6)
    }
    const setSizes = OWNABLE_TILES.map((i) => setOf(i).length)
    expect(setSizes.filter((size) => size === 2)).toHaveLength(2 + 2 + 2) // brown, dark blue, utilities
    expect(setSizes.filter((size) => size === 4)).toHaveLength(4) // stations
  })

  it.each(['CHANCE', 'FORTUNE'] as const)('has 16 %s cards including both special effects', (deck) => {
    const cards = CARDS.filter((c) => c.deck === deck)
    expect(new Set(cards.map((c) => c.text)).size).toBe(16)
    const kinds = cards.map((c) => c.effect.kind)
    expect(kinds).toEqual(expect.arrayContaining(['FESTIVAL', 'BLACKOUT', 'JAIL_FREE', 'GO_TO_JAIL']))
  })

  it('writes on every card the amount it really moves', () => {
    const format = (k: number) => (k >= 1000 ? `${k / 1000}M` : `${k}k`)
    for (const { text, effect } of CARDS) {
      if ('amount' in effect) expect(text).toContain(` ${format(Math.abs(effect.amount))}`)
      if (effect.kind === 'REPAIR') {
        expect(text).toContain(`${format(effect.perHouse)} mỗi căn nhà, ${format(effect.perHotel)} mỗi khách sạn`)
      }
      if (effect.kind === 'MOVE_TO') expect(text).toContain(BOARD[effect.tile].name)
    }
  })
})

describe('starting the game', () => {
  it('gives everyone 15M on GO and lets the first seat roll', () => {
    const s = newGame(3)
    expect(s.players.map((p) => [p.cash, p.position])).toEqual([[15000, 0], [15000, 0], [15000, 0]])
    expect([s.phase, current(s)]).toEqual(['ROLL', 'a'])
  })

  it('is up to the host, with 2 to 6 players', () => {
    const lobby = (count: number) => createLobby('a', seats(count), NO_RULES)
    expectRefused(lobby(3), { type: 'START_GAME', playerId: 'b' })
    expectRefused(lobby(1), { type: 'START_GAME', playerId: 'a' })
    expectRefused(lobby(7), { type: 'START_GAME', playerId: 'a' })
    expect(act(lobby(6), { type: 'START_GAME', playerId: 'a' }).phase).toBe('ROLL')
    expectRefused(newGame(), { type: 'START_GAME', playerId: 'a' })
  })
})

describe('who may act', () => {
  // On b's turn, so that the host (a), the player on turn (b) and the debtor (c) are three people.
  const onTurn = skipTurn(newGame())
  const landed = landOn(onTurn, LANDMARK)
  const birthday = draw(setPlayer(onTurn, 'c', { cash: 0 }), 'FORTUNE', (e) => e.kind === 'MONEY_EACH' && e.amount > 0)
  const everyPhase: [Phase, GameState, active: string][] = [
    ['LOBBY', createLobby('a', seats(4), NO_RULES), 'a'],
    ['ROLL', onTurn, 'b'],
    ['MOVING', act(onTurn, { type: 'ROLL_DICE', playerId: 'b' }), 'b'],
    ['ACTION', landed, 'b'],
    ['AUCTION', act(landed, { type: 'DECLINE_BUY', playerId: 'b' }), 'b'],
    ['DEBT_RESOLUTION', birthday, 'c'],
    ['END_TURN', landOn(onTurn, 20), 'b'],
    ['GAME_OVER', { ...onTurn, phase: 'GAME_OVER', winnerId: 'a' }, 'b'],
  ]

  /** Written out by hand on purpose: loosening the engine's own table has to fail here. */
  const MANAGE: Phase[] = ['ROLL', 'END_TURN']
  const RAISE_CASH: Phase[] = ['ROLL', 'ACTION', 'DEBT_RESOLUTION', 'END_TURN']
  const RULE_BOOK: Record<GameAction['type'], [who: 'host' | 'active' | 'anyone', phases: Phase[]]> = {
    START_GAME: ['host', ['LOBBY']],
    RESOLVE_AUCTION: ['host', ['AUCTION']],
    PLACE_BID: ['anyone', ['AUCTION']],
    PASS_BID: ['anyone', ['AUCTION']],
    RESPOND_TRADE: ['anyone', MANAGE],
    PROPOSE_TRADE: ['active', MANAGE],
    BUILD_HOUSE: ['active', MANAGE],
    UNMORTGAGE: ['active', MANAGE],
    SELL_HOUSE: ['active', RAISE_CASH],
    MORTGAGE: ['active', RAISE_CASH],
    ROLL_DICE: ['active', ['ROLL']],
    PAY_JAIL_FINE: ['active', ['ROLL']],
    USE_JAIL_CARD: ['active', ['ROLL']],
    FINISH_MOVE: ['active', ['MOVING']],
    BUY_PROPERTY: ['active', ['ACTION']],
    DECLINE_BUY: ['active', ['ACTION']],
    APPLY_FESTIVAL: ['active', ['ACTION']],
    APPLY_BLACKOUT: ['active', ['ACTION']],
    DECLARE_BANKRUPTCY: ['active', ['DEBT_RESOLUTION']],
    END_TURN: ['active', ['END_TURN']],
  }
  const WRONG_PHASE = 'Chưa làm được việc này lúc này.'
  const NOT_HOST = 'Chỉ chủ phòng mới làm được việc này.'
  const NOT_YOUR_TURN = 'Chưa tới lượt bạn.'

  it.each(oneOfEach('a'))('$type is open to the right player in the right phase only', ({ type }) => {
    const [who, phases] = RULE_BOOK[type]
    for (const [phase, s, active] of everyPhase) {
      expect(s.phase).toBe(phase)
      const by = (id: string) => oneOfEach(id).find((action) => action.type === type)!
      expectRefused(s, by('stranger'), 'Bạn không có trong ván này.')
      for (const id of ['a', 'b', 'c', 'd']) {
        if (!phases.includes(phase)) expectRefused(s, by(id), WRONG_PHASE)
        else if (who === 'host' && id !== 'a') expectRefused(s, by(id), NOT_HOST)
        else if (who === 'active' && id !== active) expectRefused(s, by(id), NOT_YOUR_TURN)
        // Past the gate. The action's own checks may still refuse it, but not for these reasons.
        else expect([WRONG_PHASE, NOT_HOST, NOT_YOUR_TURN]).not.toContain(getActionError(s, by(id)))
      }
    }
  })

  it('lets the active player take the basic steps of the game', () => {
    const allowed = everyPhase.map(([phase, s, active]) => {
      const legal = oneOfEach(active).filter((action) => !getActionError(s, action))
      return [phase, legal.map((action) => action.type)] as const
    })
    expect(Object.fromEntries(allowed)).toEqual({
      LOBBY: ['START_GAME'],
      ROLL: ['ROLL_DICE', 'PROPOSE_TRADE'],
      MOVING: ['FINISH_MOVE'],
      ACTION: ['BUY_PROPERTY', 'DECLINE_BUY'],
      AUCTION: ['PLACE_BID', 'PASS_BID'],
      DEBT_RESOLUTION: ['DECLARE_BANKRUPTCY'],
      END_TURN: ['PROPOSE_TRADE', 'END_TURN'],
      GAME_OVER: [],
    })
  })

  it('refuses malformed payloads instead of throwing', () => {
    const trading = own(newGame(), 'a', [LANDMARK])
    const auction = act(landOn(newGame(), LANDMARK), { type: 'DECLINE_BUY', playerId: 'a' })
    const garbage: [GameState, object][] = [
      [trading, {}],
      [trading, { type: 'toString', playerId: 'a' }],
      [trading, { type: '__proto__', playerId: 'a' }],
      ...[undefined, null, -1, 2, 999, 1.5, 'x', '__proto__', {}].map(
        (tile): [GameState, object] => [trading, { type: 'MORTGAGE', playerId: 'a', tile }],
      ),
      ...[undefined, null, NaN, Infinity, -50, 99.5, '1000'].map(
        (amount): [GameState, object] => [auction, { type: 'PLACE_BID', playerId: 'b', amount }],
      ),
      ...[
        undefined,
        null,
        'x',
        {},
        { ...EMPTY, tiles: null },
        { ...EMPTY, tiles: 'x' },
        { ...EMPTY, tiles: ['39'] },
        { ...EMPTY, tiles: [LANDMARK, LANDMARK] },
        { ...EMPTY, cash: -1 },
        { ...EMPTY, cash: 0.5 },
        { ...EMPTY, jailCards: -1 },
      ].map((give): [GameState, object] => [
        trading,
        { type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b', give, receive: { ...EMPTY, cash: 100 } },
      ]),
      [trading, { type: 'RESPOND_TRADE', playerId: 'a' }],
    ]
    for (const [s, action] of garbage) expectRefused(s, action as GameAction)
  })
})

describe('moving around the board', () => {
  it('walks only once the move is finished, and pays 2M for passing GO', () => {
    const start = setPlayer(newGame(), 'a', { position: 38 })
    const rolling = act(start, { type: 'ROLL_DICE', playerId: 'a' }, seededRng(1))
    expect(rolling.phase).toBe('MOVING')
    expect(player(rolling, 'a').position).toBe(38)
    expect(rolling.pendingSteps).toBe(rolling.dice![0] + rolling.dice![1])

    const landed = roll(start, 1, 2)
    expect(player(landed, 'a').position).toBe(1)
    expect(cash(landed, 'a')).toBe(17000)
  })

  it('gives another roll after a double, and only then', () => {
    let s = roll(newGame(), 3, 3) // Ninh Bình
    expectRefused(s, { type: 'ROLL_DICE', playerId: 'a' })
    s = act(s, { type: 'BUY_PROPERTY', playerId: 'a' })
    expect([s.phase, current(s)]).toEqual(['ROLL', 'a'])
    expectRefused(s, { type: 'END_TURN', playerId: 'a' })

    s = act(roll(s, 1, 2), { type: 'BUY_PROPERTY', playerId: 'a' }) // Hải Phòng
    expect(s.phase).toBe('END_TURN')
    expectRefused(s, { type: 'ROLL_DICE', playerId: 'a' })
    s = act(s, { type: 'END_TURN', playerId: 'a' })
    expect([s.phase, current(s), s.doublesCount]).toEqual(['ROLL', 'b', 0])
  })

  it('sends the third double in a row straight to jail, without walking', () => {
    let s = act(roll(newGame(), 3, 3), { type: 'BUY_PROPERTY', playerId: 'a' }) // 6
    s = act(roll(s, 1, 1), { type: 'BUY_PROPERTY', playerId: 'a' }) // 8
    s = act(edit(s, (d) => void (player(d, 'a').position = 39)), { type: 'ROLL_DICE', playerId: 'a' }) // 1 + 1
    expect(player(s, 'a')).toMatchObject({ position: 10, inJail: true, cash: 13000 }) // no GO bonus
    expect([s.phase, s.canRoll, s.pendingSteps]).toEqual(['END_TURN', false, null])
    s = act(s, { type: 'END_TURN', playerId: 'a' })
    expect([current(s), s.doublesCount]).toEqual(['b', 0])
  })

  it('forgets doubles from earlier turns', () => {
    let s = edit(newGame(2), (d) => void (d.doublesCount = 2))
    s = skipTurn(skipTurn(s))
    s = roll(setPlayer(s, 'a', { position: 16 }), 2, 2) // Free Parking
    expect(player(s, 'a').inJail).toBe(false)
    expect(s.phase).toBe('ROLL')
  })
})

describe('jail', () => {
  const jailed = (patch = {}) => setPlayer(newGame(), 'a', { position: 10, inJail: true, ...patch })

  it('swallows the extra roll of a double that lands on Go To Jail', () => {
    const s = roll(setPlayer(newGame(), 'a', { position: 26 }), 2, 2)
    expect(player(s, 'a')).toMatchObject({ position: 10, inJail: true, cash: 15000 })
    expect(s.phase).toBe('END_TURN')
  })

  it('opens on a double, which does not earn another roll', () => {
    const s = roll(jailed({ jailTurns: 1 }), 5, 5)
    expect(player(s, 'a')).toMatchObject({ position: 20, inJail: false, jailTurns: 0, cash: 15000 })
    expect(s.phase).toBe('END_TURN')
  })

  it('keeps the player in after a failed roll', () => {
    const s = roll(jailed(), 1, 2)
    expect(player(s, 'a')).toMatchObject({ position: 10, inJail: true, jailTurns: 1 })
    expect(s.phase).toBe('END_TURN')
  })

  it('opens for 500k, then the player rolls as usual', () => {
    let s = act(jailed({ jailTurns: 2 }), { type: 'PAY_JAIL_FINE', playerId: 'a' })
    expect(player(s, 'a')).toMatchObject({ inJail: false, jailTurns: 0, cash: 14500 })
    s = roll(s, 5, 5)
    expect([player(s, 'a').position, s.phase]).toEqual([20, 'ROLL'])
    expectRefused(jailed({ cash: 499 }), { type: 'PAY_JAIL_FINE', playerId: 'a' })
    expectRefused(newGame(), { type: 'PAY_JAIL_FINE', playerId: 'a' })
  })

  it('opens for a card, which is used up', () => {
    const jailCards = [cardId('CHANCE', (e) => e.kind === 'JAIL_FREE')]
    const s = act(jailed({ jailCards }), { type: 'USE_JAIL_CARD', playerId: 'a' })
    expect(player(s, 'a')).toMatchObject({ inJail: false, jailCards: [], cash: 15000 })
    expect(s.phase).toBe('ROLL')
    expectRefused(jailed(), { type: 'USE_JAIL_CARD', playerId: 'a' })
    expectRefused(setPlayer(newGame(), 'a', { jailCards }), { type: 'USE_JAIL_CARD', playerId: 'a' })
  })

  it('charges 500k on the third failed roll and lets the player go', () => {
    const s = roll(jailed({ jailTurns: 2 }), 1, 2)
    expect(player(s, 'a')).toMatchObject({ position: 13, inJail: false, jailTurns: 0, cash: 14500 })
    expect(s.phase).toBe('ACTION')
  })

  it('waits for a player who has to raise the forced 500k, then resumes the walk', () => {
    let s = roll(own(jailed({ jailTurns: 2, cash: 100 }), 'a', [LANDMARK]), 1, 2)
    expect([s.phase, player(s, 'a').position]).toEqual(['DEBT_RESOLUTION', 10])
    s = act(s, { type: 'MORTGAGE', playerId: 'a', tile: LANDMARK })
    expect([s.phase, cash(s, 'a')]).toEqual(['MOVING', 100 + 2000 - 500])
    s = act(s, { type: 'FINISH_MOVE', playerId: 'a' })
    expect([s.phase, player(s, 'a').position]).toEqual(['ACTION', 13])
  })

  it('passes the turn when the forced 500k bankrupts the player', () => {
    let s = roll(jailed({ jailTurns: 2, cash: 100 }), 1, 2)
    s = act(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect([s.phase, current(s), s.pendingSteps]).toEqual(['ROLL', 'b', null])
  })

  it('does not stop the prisoner from collecting rent', () => {
    let s = own(setPlayer(newGame(), 'b', { position: 10, inJail: true }), 'b', [LANDMARK])
    s = landOn(s, LANDMARK)
    expect(cash(s, 'b')).toBe(15500)
  })
})

describe('buying', () => {
  it('takes the price and hands over the deed', () => {
    const s = act(landOn(newGame(), LANDMARK), { type: 'BUY_PROPERTY', playerId: 'a' })
    expect([cash(s, 'a'), s.properties[LANDMARK].ownerId, s.phase]).toEqual([11000, 'a', 'END_TURN'])
  })

  it('lets a player who is short of cash pawn a deed first', () => {
    let s = landOn(own(setPlayer(newGame(), 'a', { cash: 3000 }), 'a', [5]), LANDMARK)
    expectRefused(s, { type: 'BUY_PROPERTY', playerId: 'a' })
    s = act(s, { type: 'MORTGAGE', playerId: 'a', tile: 5 })
    expect(s.phase).toBe('ACTION')
    s = act(s, { type: 'BUY_PROPERTY', playerId: 'a' })
    expect([cash(s, 'a'), s.phase]).toEqual([0, 'END_TURN'])
  })
})

describe('auction', () => {
  const open = (s = newGame()) => act(landOn(s, LANDMARK), { type: 'DECLINE_BUY', playerId: current(s) })
  const bid = (s: GameState, playerId: string, amount: number) => act(s, { type: 'PLACE_BID', playerId, amount })
  const pass = (s: GameState, playerId: string) => act(s, { type: 'PASS_BID', playerId })

  it('sells to the highest of several bidders, then returns to the turn', () => {
    let s = open()
    expect(s.auction).toMatchObject({ tile: LANDMARK, bidderIds: ['a', 'b', 'c', 'd'], bidCount: 0 })
    s = bid(s, 'b', 1000)
    s = bid(s, 'c', 1050)
    s = bid(s, 'a', 1500) // the player who declined may bid too
    s = pass(s, 'd')
    s = bid(s, 'b', 2000)
    expect(s.auction).toMatchObject({ highestBid: 2000, highestBidderId: 'b', bidCount: 4 })
    s = pass(pass(s, 'c'), 'a')
    expect(s.auction).toBeNull()
    expect(s.properties[LANDMARK].ownerId).toBe('b')
    expect(s.players.map((p) => p.cash)).toEqual([15000, 13000, 15000, 15000])
    expect([s.phase, current(s)]).toEqual(['END_TURN', 'a'])
  })

  it('refuses low, unaffordable and out-of-place bids', () => {
    let s = open(setPlayer(newGame(), 'c', { cash: 1200 }))
    expectRefused(s, { type: 'PLACE_BID', playerId: 'b', amount: 49 })
    s = bid(s, 'b', 1000)
    expectRefused(s, { type: 'PLACE_BID', playerId: 'c', amount: 1000 })
    expectRefused(s, { type: 'PLACE_BID', playerId: 'c', amount: 1049 })
    expectRefused(s, { type: 'PLACE_BID', playerId: 'c', amount: 1250 })
    expectRefused(s, { type: 'PLACE_BID', playerId: 'b', amount: 2000 }) // already leading
    expectRefused(s, { type: 'PASS_BID', playerId: 'b' }) // the leader cannot back out
    s = pass(s, 'd')
    expectRefused(s, { type: 'PLACE_BID', playerId: 'd', amount: 2000 }) // out is out
    expectRefused(s, { type: 'PASS_BID', playerId: 'd' })
    for (const type of ['ROLL_DICE', 'END_TURN', 'BUY_PROPERTY'] as const) {
      expectRefused(s, { type, playerId: 'a' })
    }
    expectRefused(s, { type: 'MORTGAGE', playerId: 'a', tile: LANDMARK })
  })

  it('leaves the deed with the bank when everyone passes', () => {
    const s = ['a', 'b', 'c', 'd'].reduce(pass, open())
    expect([s.phase, s.auction, s.properties[LANDMARK].ownerId]).toEqual(['END_TURN', null, null])
  })

  it('still lets the last player in take the deed for the minimum', () => {
    let s = ['a', 'b', 'c'].reduce(pass, open())
    expect(s.phase).toBe('AUCTION')
    s = bid(s, 'd', 50)
    expect([s.phase, s.properties[LANDMARK].ownerId, cash(s, 'd')]).toEqual(['END_TURN', 'd', 14950])
  })

  it('ends when the host reports that time is up', () => {
    let s = bid(open(), 'b', 1000)
    expectRefused(s, { type: 'RESOLVE_AUCTION', playerId: 'b', bidCount: 1 }) // not the host
    expectRefused(s, { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 0 }) // timer from before the bid
    s = act(s, { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 1 })
    expect([s.phase, s.properties[LANDMARK].ownerId, cash(s, 'b')]).toEqual(['END_TURN', 'b', 14000])

    const silent = act(open(), { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 0 })
    expect([silent.phase, silent.properties[LANDMARK].ownerId]).toEqual(['END_TURN', null])
  })

  it('keeps running after the host went bankrupt, without inviting them', () => {
    let s = skipTurn(setPlayer(newGame(), 'a', { bankrupt: true, cash: 0 }))
    s = open(s)
    expect(s.auction!.bidderIds).toEqual(['b', 'c', 'd'])
    s = act(s, { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 0 })
    expect(s.phase).toBe('END_TURN')
  })

  it('gives the roll back to a player who came here on a double', () => {
    let s = roll(setPlayer(newGame(), 'a', { position: 35 }), 2, 2)
    s = act(s, { type: 'DECLINE_BUY', playerId: 'a' })
    s = ['a', 'b', 'c', 'd'].reduce(pass, s)
    expect([s.phase, current(s)]).toEqual(['ROLL', 'a'])
  })
})

describe('rent', () => {
  const paidOn = (tile: number, s: GameState) => {
    const after = landOn(s, tile)
    expect(cash(after, 'a') + cash(after, 'b')).toBe(30000)
    expect(after.phase).toBe('END_TURN')
    return cash(after, 'b') - 15000
  }

  it.each([
    ['one street', [LANDMARK], {}, 500],
    ['a full set without houses', [37, LANDMARK], {}, 1000],
    ['1 house', [37, LANDMARK], { houses: 1 }, 2000],
    ['3 houses', [37, LANDMARK], { houses: 3 }, 14000],
    ['a mortgaged street', [37, LANDMARK], { mortgaged: true }, 0],
  ])('charges for %s', (_, tiles, patch, rent) => {
    expect(paidOn(LANDMARK, own(newGame(), 'b', tiles, patch))).toBe(rent)
  })

  it('charges for a hotel', () => {
    const s = landOn(own(setPlayer(newGame(), 'a', { cash: 21000 }), 'b', [37, LANDMARK], { houses: 5 }), LANDMARK)
    expect([cash(s, 'a'), cash(s, 'b')]).toEqual([1000, 35000])
  })

  it('still doubles a full set when only the other street is mortgaged', () => {
    const s = own(own(newGame(), 'b', [LANDMARK]), 'b', [37], { mortgaged: true })
    expect(paidOn(LANDMARK, s)).toBe(1000)
  })

  it.each([
    [[5], 250],
    [[5, 15], 500],
    [[5, 15, 25], 1000],
    [[5, 15, 25, 35], 2000],
  ])('grows with the number of stations: %j', (tiles, rent) => {
    expect(paidOn(5, own(newGame(), 'b', tiles))).toBe(rent)
  })

  it('multiplies the dice for utilities: x40 for one, x100 for both', () => {
    expect(paidOn(12, own(newGame(), 'b', [12]))).toBe(3 * 40)
    expect(paidOn(12, own(newGame(), 'b', [12, 28]))).toBe(3 * 100)
  })

  it('is free on your own land, even without a đồng in hand', () => {
    const s = landOn(own(setPlayer(newGame(), 'a', { cash: 0 }), 'a', [LANDMARK]), LANDMARK)
    expect([cash(s, 'a'), s.phase, s.debts]).toEqual([0, 'END_TURN', []])
  })
})

describe('houses', () => {
  const tile = (type: 'BUILD_HOUSE' | 'SELL_HOUSE' | 'MORTGAGE' | 'UNMORTGAGE', index: number): GameAction => ({
    type,
    playerId: 'a',
    tile: index,
  })
  const set = own(newGame(), 'a', [37, LANDMARK])

  it('go up evenly, 4 houses and then a hotel', () => {
    let s = setPlayer(set, 'a', { cash: 20500 })
    for (let level = 1; level <= 5; level++) {
      s = act(s, tile('BUILD_HOUSE', 37))
      if (level < 5) expectRefused(s, tile('BUILD_HOUSE', 37)) // ahead of Landmark 81
      s = act(s, tile('BUILD_HOUSE', LANDMARK))
      expect(s.properties[LANDMARK].houses).toBe(level)
    }
    expect([cash(s, 'a'), s.phase]).toEqual([500, 'ROLL'])
    expectRefused(setPlayer(s, 'a', { cash: 9000 }), tile('BUILD_HOUSE', 37))
  })

  it('need the full set, unmortgaged, on streets, and cash', () => {
    expectRefused(own(newGame(), 'a', [LANDMARK]), tile('BUILD_HOUSE', LANDMARK))
    expectRefused(own(set, 'b', [37]), tile('BUILD_HOUSE', LANDMARK))
    expectRefused(own(set, 'a', [37], { mortgaged: true }), tile('BUILD_HOUSE', LANDMARK))
    expectRefused(own(newGame(), 'a', [5, 15, 25, 35]), tile('BUILD_HOUSE', 5))
    expectRefused(setPlayer(set, 'a', { cash: 1999 }), tile('BUILD_HOUSE', LANDMARK))
  })

  it('are sold evenly for half price', () => {
    let s = own(own(set, 'a', [37], { houses: 5 }), 'a', [LANDMARK], { houses: 4 })
    expectRefused(s, tile('SELL_HOUSE', LANDMARK))
    s = act(s, tile('SELL_HOUSE', 37))
    expect([s.properties[37].houses, cash(s, 'a')]).toEqual([4, 16000])
    s = act(s, tile('SELL_HOUSE', LANDMARK))
    expectRefused(s, tile('SELL_HOUSE', LANDMARK))
    expectRefused(set, tile('SELL_HOUSE', LANDMARK))
  })

  it('mortgage pays 50% and costs 55% to lift', () => {
    let s = act(set, tile('MORTGAGE', 37))
    expect([cash(s, 'a'), s.properties[37].mortgaged]).toEqual([16750, true])
    expectRefused(s, tile('MORTGAGE', 37))
    expectRefused(setPlayer(s, 'a', { cash: 1924 }), tile('UNMORTGAGE', 37))
    s = act(s, tile('UNMORTGAGE', 37))
    expect([cash(s, 'a'), s.properties[37].mortgaged]).toEqual([14825, false])
    expectRefused(s, tile('UNMORTGAGE', 37))
  })

  it('block mortgages anywhere in their set', () => {
    expectRefused(own(set, 'a', [37], { houses: 1 }), tile('MORTGAGE', LANDMARK))
  })
})

describe('debt and bankruptcy', () => {
  /** "a" owes "b" 20M of hotel rent. */
  const ruined = (s = newGame()) => landOn(own(s, 'b', [37, LANDMARK], { houses: 5 }), LANDMARK)

  it('pays automatically as soon as enough cash is raised', () => {
    let s = own(setPlayer(newGame(), 'a', { cash: 100 }), 'a', [1, 3], { houses: 2 })
    s = landOn(own(s, 'a', [5]), 38) // luxury tax, 1M
    expect([s.phase, s.debts]).toEqual(['DEBT_RESOLUTION', [{ debtorId: 'a', creditorId: null, amount: 1000 }]])
    s = act(s, { type: 'SELL_HOUSE', playerId: 'a', tile: 1 })
    expect([s.phase, cash(s, 'a')]).toEqual(['DEBT_RESOLUTION', 350])
    s = act(s, { type: 'MORTGAGE', playerId: 'a', tile: 5 })
    expect([s.phase, cash(s, 'a'), s.debts]).toEqual(['END_TURN', 350, []])
  })

  it('gives back the extra roll of a double once the debt is paid', () => {
    let s = own(setPlayer(newGame(), 'a', { cash: 0, position: 34 }), 'a', [5])
    s = act(roll(s, 2, 2), { type: 'MORTGAGE', playerId: 'a', tile: 5 }) // luxury tax
    expect([s.phase, current(s), cash(s, 'a')]).toEqual(['ROLL', 'a', 0])
  })

  it('does not let a debtor who can pay give up, trade, build or end the turn', () => {
    const s = landOn(own(setPlayer(newGame(), 'a', { cash: 0 }), 'a', [LANDMARK]), 4) // owes exactly its pawn value
    expect(s.phase).toBe('DEBT_RESOLUTION')
    for (const action of oneOfEach('a')) {
      if (action.type !== 'MORTGAGE') expectRefused(s, action)
    }
    expectRefused(s, {
      type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b',
      give: { ...EMPTY, tiles: [LANDMARK] }, receive: { ...EMPTY, cash: 3000 },
    })
    const paid = act(s, { type: 'MORTGAGE', playerId: 'a', tile: LANDMARK })
    expect([paid.phase, cash(paid, 'a')]).toEqual(['END_TURN', 0])
  })

  it('to a player hands them all cash, deeds and jail cards, with houses sold at half price', () => {
    const jailCards = [cardId('CHANCE', (e) => e.kind === 'JAIL_FREE')]
    let s = own(setPlayer(newGame(), 'a', { jailCards }), 'a', [1, 3], { houses: 2 })
    s = ruined(own(s, 'a', [5], { mortgaged: true }))
    s = act(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect(player(s, 'a')).toMatchObject({ bankrupt: true, cash: 0, jailCards: [] })
    expect(player(s, 'b')).toMatchObject({ cash: 15000 + 15000 + 4 * 250, jailCards })
    expect(s.properties[1]).toMatchObject({ ownerId: 'b', houses: 0, mortgaged: false })
    expect(s.properties[5]).toMatchObject({ ownerId: 'b', mortgaged: true })
    expect([s.phase, current(s), s.debts]).toEqual(['ROLL', 'b', []])
  })

  it('to the bank puts the deeds back on sale, clean', () => {
    let s = own(setPlayer(newGame(), 'a', { cash: 100 }), 'a', [1, 3], { mortgaged: true, festivalUntil: 99 })
    s = act(landOn(s, 4), { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    for (const i of [1, 3]) {
      expect(s.properties[i]).toEqual({
        ownerId: null, houses: 0, mortgaged: false, festivalUntil: 0, blackoutUntil: 0,
      })
    }
    expect([current(s), s.players.slice(1).map((p) => p.cash)]).toEqual(['b', [15000, 15000, 15000]])
  })

  it('skips bankrupt players from then on and shuts them out', () => {
    let s = act(ruined(newGame(3)), { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    for (const action of oneOfEach('a')) expectRefused(s, action)
    s = skipTurn(skipTurn(s)) // b, c
    expect(current(s)).toBe('b')
  })

  it('ends the game when one player is left', () => {
    const s = act(ruined(newGame(2)), { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect([s.phase, s.winnerId]).toEqual(['GAME_OVER', 'b'])
    for (const id of ['a', 'b']) for (const action of oneOfEach(id)) expectRefused(s, action)
  })

  describe('of someone who is not on turn', () => {
    const birthday = (s: GameState) => draw(s, 'FORTUNE', (e) => e.kind === 'MONEY_EACH' && e.amount > 0)

    it('waits for that player, then continues the turn', () => {
      let s = birthday(own(setPlayer(newGame(), 'c', { cash: 100 }), 'c', [5]))
      expect([s.phase, s.debts[0].debtorId, current(s)]).toEqual(['DEBT_RESOLUTION', 'c', 'a'])
      expectRefused(s, { type: 'END_TURN', playerId: 'a' })
      expectRefused(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
      s = act(s, { type: 'MORTGAGE', playerId: 'c', tile: 5 })
      expect(s.players.map((p) => p.cash)).toEqual([15900, 14700, 800, 14700])
      expect([s.phase, current(s)]).toEqual(['END_TURN', 'a'])
    })

    it('goes on with the turn if that player goes bankrupt', () => {
      let s = birthday(setPlayer(newGame(), 'b', { cash: 100 }))
      s = act(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'b' })
      expect(s.players.map((p) => p.cash)).toEqual([15700, 0, 14700, 14700])
      expect([s.phase, current(s)]).toEqual(['END_TURN', 'a'])
      expect(current(act(s, { type: 'END_TURN', playerId: 'a' }))).toBe('c')
    })
  })

  it('stops at the first creditor the player cannot pay', () => {
    let s = setPlayer(newGame(), 'a', { cash: 700 })
    s = draw(s, 'CHANCE', (e) => e.kind === 'MONEY_EACH' && e.amount < 0) // 500 to each
    expect(s.debts[0]).toEqual({ debtorId: 'a', creditorId: 'c', amount: 500 })
    s = act(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect(s.players.map((p) => p.cash)).toEqual([0, 15500, 15200, 15000])
    expect([s.phase, current(s), s.debts]).toEqual(['ROLL', 'b', []])
  })
})

describe('trade', () => {
  const PAWNED = 'Phải chuộc đất đang thế chấp trước khi giao dịch.'
  const BUILT = 'Phải bán hết nhà trong bộ màu trước khi giao dịch.'
  const jailCards = [cardId('FORTUNE', (e) => e.kind === 'JAIL_FREE')]
  const s0 = own(own(setPlayer(newGame(), 'a', { jailCards }), 'a', [LANDMARK, 5]), 'b', [37, 1])
  const propose = (s: GameState, give: Partial<TradeSide>, receive: Partial<TradeSide>, toId = 'b') =>
    ({
      type: 'PROPOSE_TRADE', playerId: current(s), toId,
      give: { ...EMPTY, ...give }, receive: { ...EMPTY, ...receive },
    }) satisfies GameAction
  const respond = (s: GameState, playerId: string, accept: boolean): GameAction => ({
    type: 'RESPOND_TRADE', playerId, accept, tradeId: s.trade!.id,
  })

  it('swaps cash, deeds and jail cards once the other player accepts', () => {
    let s = act(s0, propose(s0, { cash: 500, tiles: [5], jailCards: 1 }, { tiles: [37] }))
    expect([s.phase, s.properties[37].ownerId]).toEqual(['ROLL', 'b'])
    expectRefused(s, respond(s, 'a', true)) // proposer cannot accept for them
    expectRefused(s, respond(s, 'c', true))
    expectRefused(s, respond(s, 'c', false))
    s = act(s, respond(s, 'b', true))
    expect([cash(s, 'a'), cash(s, 'b')]).toEqual([14500, 15500])
    expect([s.properties[5].ownerId, s.properties[37].ownerId]).toEqual(['b', 'a'])
    expect([player(s, 'a').jailCards, player(s, 'b').jailCards]).toEqual([[], jailCards])
    expect([s.trade, s.phase, current(s)]).toEqual([null, 'ROLL', 'a'])
  })

  it('leaves mortgaged deeds out until they are bought back', () => {
    const s = own(own(s0, 'a', [5], { mortgaged: true }), 'b', [1], { mortgaged: true })
    expectRefused(s, propose(s, { tiles: [5] }, { cash: 700 }), PAWNED)
    expectRefused(s, propose(s, { cash: 700 }, { tiles: [1] }), PAWNED)
    const redeemed = act(s, { type: 'UNMORTGAGE', playerId: 'a', tile: 5 })
    expect(act(redeemed, propose(redeemed, { tiles: [5] }, { cash: 700 })).trade).not.toBeNull()
  })

  it('can be declined or withdrawn, never blocking the turn', () => {
    const s = act(s0, propose(s0, { cash: 100 }, { tiles: [37] }))
    for (const id of ['a', 'b']) {
      const after = act(s, respond(s, id, false))
      expect([after.trade, after.properties[37].ownerId, cash(after, 'a')]).toEqual([null, 'b', 15000])
    }
    expect(roll(s, 1, 2).trade).toBeNull()
    expect(skipTurn(s).trade).toBeNull()
  })

  it('only covers what both sides really own, without houses', () => {
    const refusals: [Partial<TradeSide>, Partial<TradeSide>, string?][] = [
      [{}, {}],
      [{ cash: 15001 }, { tiles: [37] }],
      [{ cash: 100 }, { cash: 15001 }],
      [{ tiles: [37] }, { cash: 100 }], // b's deed
      [{ tiles: [6] }, { cash: 100 }], // nobody's
      [{ cash: 100 }, { tiles: [LANDMARK] }], // a's own
      [{ jailCards: 2 }, { cash: 100 }],
      [{ cash: 100 }, { jailCards: 1 }],
      [{ cash: 100 }, { tiles: [37] }, 'a'],
      [{ cash: 100 }, { tiles: [37] }, 'stranger'],
    ]
    for (const [give, receive, toId] of refusals) expectRefused(s0, propose(s0, give, receive, toId))

    const built = own(own(s0, 'a', [37], { houses: 1 }), 'a', [LANDMARK], { houses: 0 })
    expectRefused(built, propose(built, { tiles: [37] }, { cash: 100 }))
    expectRefused(built, propose(built, { tiles: [LANDMARK] }, { cash: 100 })) // houses next door

    const broke = setPlayer(s0, 'c', { bankrupt: true })
    expectRefused(broke, propose(broke, { cash: 100 }, {}, 'c'))
  })

  it('allows one open offer at a time, from the player on turn', () => {
    const s = act(s0, propose(s0, { cash: 100 }, { tiles: [37] }))
    expectRefused(s, propose(s, { cash: 200 }, { tiles: [37] }))
    expectRefused(s0, { ...propose(s0, { tiles: [37] }, { cash: 100 }, 'a'), playerId: 'b' })
  })

  it('cannot be swapped for a worse one while the other player is answering', () => {
    const generous = act(s0, propose(s0, { cash: 5000 }, { tiles: [37] }))
    let s = act(generous, respond(generous, 'a', false))
    s = act(s, propose(s, { cash: 1 }, { tiles: [37] }))
    expectRefused(s, respond(generous, 'b', true))
  })

  // In jail, with a full set, houses elsewhere and a pawned station: every kind of move is possible.
  let busy = setPlayer(newGame(), 'a', { position: 10, inJail: true, jailCards })
  busy = own(own(busy, 'a', [37, LANDMARK]), 'a', [1, 3], { houses: 1 })
  busy = own(busy, 'a', [15], { mortgaged: true })
  const offered = act(busy, propose(busy, { cash: 14900, tiles: [LANDMARK], jailCards: 1 }, { cash: 5000 }))

  it.each<[string, GameAction]>([
    ['pawns the promised deed', { type: 'MORTGAGE', playerId: 'a', tile: LANDMARK }],
    ['spends the promised cash on lifting a mortgage', { type: 'UNMORTGAGE', playerId: 'a', tile: 15 }],
    ['spends the promised cash on a house next to the deed', { type: 'BUILD_HOUSE', playerId: 'a', tile: 37 }],
    ['sells a house', { type: 'SELL_HOUSE', playerId: 'a', tile: 1 }],
    ['spends the promised cash on the jail fine', { type: 'PAY_JAIL_FINE', playerId: 'a' }],
    ['uses the promised jail card', { type: 'USE_JAIL_CARD', playerId: 'a' }],
  ])('is withdrawn when the proposer %s before the answer', (_, move) => {
    const s = act(offered, move)
    expect([s.trade, s.phase]).toEqual([null, 'ROLL'])
    expectRefused(s, respond(offered, 'b', true), 'Đề nghị này không còn nữa.')
    const again = act(s, propose(s, { cash: 100 }, { cash: 200 }))
    expectRefused(again, respond(offered, 'b', true), 'Đề nghị này không còn nữa.')
  })

  // The second lock. No action leads here any more, so the state is changed behind the engine's back.
  const open = act(s0, propose(s0, { cash: 500, tiles: [LANDMARK], jailCards: 1 }, { cash: 500, tiles: [1] }))

  it.each<[string, GameState, string]>([
    ['the proposer is short of cash', setPlayer(open, 'a', { cash: 499 }), 'A không đủ tiền mặt.'],
    ['the receiver is short of cash', setPlayer(open, 'b', { cash: 499 }), 'B không đủ tiền mặt.'],
    ['the proposer lost the deed', own(open, 'c', [LANDMARK]), 'A không sở hữu ô đất này.'],
    ['the receiver lost the deed', own(open, 'c', [1]), 'B không sở hữu ô đất này.'],
    ['the proposer has pawned the deed', own(open, 'a', [LANDMARK], { mortgaged: true }), PAWNED],
    ['the receiver has pawned the deed', own(open, 'b', [1], { mortgaged: true }), PAWNED],
    ['the set of the proposed deed has a house', own(open, 'a', [37], { houses: 1 }), BUILT],
    ['the set of the requested deed has a house', own(open, 'b', [3], { houses: 1 }), BUILT],
    ['the jail card is gone', setPlayer(open, 'a', { jailCards: [] }), 'A không đủ thẻ Miễn Tù.'],
  ])('cannot be accepted when %s', (_, s, reason) => {
    expectRefused(s, respond(s, 'b', true), reason)
    expect(act(s, respond(s, 'b', false)).trade).toBeNull() // declining always works
  })
})

describe('festival and blackout cards', () => {
  const festival = (s: GameState) => draw(s, 'CHANCE', (e) => e.kind === 'FESTIVAL')
  const blackout = (s: GameState) => draw(s, 'FORTUNE', (e) => e.kind === 'BLACKOUT')

  it('festival doubles the rent of one own deed for 3 rounds', () => {
    let s = festival(own(newGame(3), 'a', [LANDMARK]))
    expect([s.phase, s.choice]).toEqual(['ACTION', 'FESTIVAL'])
    s = act(s, { type: 'APPLY_FESTIVAL', playerId: 'a', tile: LANDMARK })
    expect(s.phase).toBe('END_TURN')
    for (let turn = 1; turn <= 9; turn++) {
      s = skipTurn(s)
      expect(getRent(s, LANDMARK), `turn ${turn}`).toBe(1000)
    }
    expect(getRent(skipTurn(s), LANDMARK)).toBe(500)
  })

  it('charges the doubled rent, on top of the full set bonus', () => {
    let s = festival(own(newGame(), 'a', [37, LANDMARK]))
    s = act(s, { type: 'APPLY_FESTIVAL', playerId: 'a', tile: LANDMARK })
    s = landOn(skipTurn(s), LANDMARK)
    expect([cash(s, 'a'), cash(s, 'b')]).toEqual([17000, 13000])
  })

  it('blackout blocks the rent for one round, including the next turn of whoever drew it', () => {
    let s = blackout(own(newGame(2), 'b', [LANDMARK]))
    expect([s.phase, s.choice]).toEqual(['ACTION', 'BLACKOUT'])
    s = act(s, { type: 'APPLY_BLACKOUT', playerId: 'a', tile: LANDMARK })
    s = landOn(skipTurn(skipTurn(s)), LANDMARK)
    expect([cash(s, 'a'), s.phase]).toEqual([15000, 'END_TURN'])
    s = landOn(skipTurn(skipTurn(s)), LANDMARK)
    expect(cash(s, 'a')).toBe(14500)
  })

  it('count rounds by the players still in the game', () => {
    const duel = setPlayer(newGame(3), 'c', { bankrupt: true, cash: 0 })
    const rentPerTurn = (s: GameState, turns: number) =>
      Array.from({ length: turns }, () => getRent((s = skipTurn(s)), LANDMARK))

    const party = act(festival(own(duel, 'a', [LANDMARK])), { type: 'APPLY_FESTIVAL', playerId: 'a', tile: LANDMARK })
    expect(rentPerTurn(party, 7)).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 500])
    const dark = act(blackout(own(duel, 'b', [LANDMARK])), { type: 'APPLY_BLACKOUT', playerId: 'a', tile: LANDMARK })
    expect(rentPerTurn(dark, 3)).toEqual([0, 0, 500])
  })

  it('blackout beats a festival on the same deed', () => {
    expect(getRent(own(newGame(), 'b', [LANDMARK], { festivalUntil: 9, blackoutUntil: 9 }), LANDMARK)).toBe(0)
  })

  it('only accept a sensible target', () => {
    let s = own(own(newGame(), 'a', [LANDMARK]), 'b', [37])
    s = own(own(s, 'a', [5], { mortgaged: true }), 'b', [15], { mortgaged: true })
    const allowed = (drawn: GameState, type: 'APPLY_FESTIVAL' | 'APPLY_BLACKOUT') =>
      BOARD.flatMap((_, tile) => (getActionError(drawn, { type, playerId: 'a', tile }) ? [] : [tile]))
    expect(allowed(festival(s), 'APPLY_FESTIVAL')).toEqual([LANDMARK])
    expect(allowed(festival(s), 'APPLY_BLACKOUT')).toEqual([])
    expect(allowed(blackout(s), 'APPLY_BLACKOUT')).toEqual([37])
    expect(allowed(blackout(s), 'APPLY_FESTIVAL')).toEqual([])
  })

  it('cannot be left without a target by pawning it', () => {
    const s = festival(own(newGame(), 'a', [LANDMARK]))
    expectRefused(s, { type: 'MORTGAGE', playerId: 'a', tile: LANDMARK })
    expectRefused(s, { type: 'END_TURN', playerId: 'a' })
    expectRefused(s, { type: 'DECLINE_BUY', playerId: 'a' })
  })

  it('do nothing when there is no possible target', () => {
    expect(festival(newGame()).phase).toBe('END_TURN')
    expect(festival(own(newGame(), 'a', [LANDMARK], { mortgaged: true })).phase).toBe('END_TURN')
    expect(blackout(newGame()).phase).toBe('END_TURN')
    expect(blackout(own(newGame(), 'a', [LANDMARK])).phase).toBe('END_TURN')
  })
})

describe('other cards', () => {
  it('shows the card that was drawn until the next roll', () => {
    const s = draw(newGame(), 'FORTUNE', (e) => e.kind === 'MONEY' && e.amount === 2000)
    expect(s.lastCard).toEqual({ playerId: 'a', cardId: 'FORTUNE-1' })
    expect(cash(s, 'a')).toBe(17000)
    expect(roll(skipTurn(s), 1, 2).lastCard).toBeNull()
  })

  it('go through the whole deck before repeating, without the jail card in hand', () => {
    const deal = (deck: DeckKind, rng = seededRng(7)) => {
      let decks = newGame().decks
      return Array.from({ length: 16 }, () => {
        const start = setPlayer(newGame(), 'a', { position: deck === 'CHANCE' ? 21 : 16 })
        const s = act(edit(start, (d) => void Object.assign(d, { decks, phase: 'MOVING', pendingSteps: 1 })), {
          type: 'FINISH_MOVE', playerId: 'a',
        }, rng)
        decks = s.decks
        return s.lastCard!.cardId
      })
    }
    expect(new Set(deal('CHANCE')).size).toBe(16)
    expect(new Set(deal('FORTUNE')).size).toBe(16)

    const held = cardId('CHANCE', (e) => e.kind === 'JAIL_FREE')
    const s = landOn(setPlayer(newGame(), 'b', { jailCards: [held] }), 22)
    expect(s.decks.CHANCE).toHaveLength(14)
    expect([s.lastCard!.cardId, ...s.decks.CHANCE]).not.toContain(held)
  })

  it('keeps a drawn jail card in hand', () => {
    const s = draw(newGame(), 'CHANCE', (e) => e.kind === 'JAIL_FREE')
    expect(player(s, 'a').jailCards).toEqual([s.lastCard!.cardId])
    expect(s.phase).toBe('END_TURN')
  })

  it('sends to jail without passing GO', () => {
    const s = draw(newGame(), 'CHANCE', (e) => e.kind === 'GO_TO_JAIL', 36)
    expect(player(s, 'a')).toMatchObject({ position: 10, inJail: true, cash: 15000 })
    expect(s.phase).toBe('END_TURN')
  })

  it('charges repairs per house and per hotel', () => {
    let s = own(own(newGame(), 'a', [1], { houses: 5 }), 'a', [3], { houses: 4 })
    s = draw(s, 'CHANCE', (e) => e.kind === 'REPAIR') // 250 and 1000
    expect(cash(s, 'a')).toBe(15000 - 1000 - 4 * 250)
  })

  it('moves the player in a second walk, collecting on the way past GO', () => {
    let s = draw(newGame(), 'CHANCE', (e) => e.kind === 'MOVE_TO' && e.tile === 19)
    expect([s.phase, s.pendingSteps, player(s, 'a').position]).toEqual(['MOVING', 37, 22])
    s = act(s, { type: 'FINISH_MOVE', playerId: 'a' })
    expect([s.phase, player(s, 'a').position, cash(s, 'a')]).toEqual(['ACTION', 19, 17000])
  })

  it('finds the nearest station and utility, also past GO', () => {
    const nearest = (kind: string, tile: number) => {
      const s = draw(newGame(), 'CHANCE', (e) => e.kind === 'MOVE_NEAREST' && e.tileKind === kind, tile)
      const { position, cash } = player(act(s, { type: 'FINISH_MOVE', playerId: 'a' }), 'a')
      return [position, cash]
    }
    expect(nearest('STATION', 22)).toEqual([25, 15000])
    expect(nearest('STATION', 36)).toEqual([5, 17000])
    expect(nearest('UTILITY', 36)).toEqual([12, 17000])
  })

  it('walks back 3 tiles, onto a tax or another card', () => {
    const back = (tile: number) => {
      const s = draw(newGame(), 'CHANCE', (e) => e.kind === 'MOVE_BY', tile)
      expect(s.pendingSteps).toBe(-3)
      return act(s, { type: 'FINISH_MOVE', playerId: 'a' })
    }
    expect(player(back(7), 'a')).toMatchObject({ position: 4, cash: 13000 })
    const chained = back(36)
    expect(player(chained, 'a').position).toBe(33)
    expect(chained.lastCard!.cardId).toMatch(/^FORTUNE/)
  })

  it('keeps the extra roll of a double through a card move', () => {
    let s = edit(setPlayer(newGame(), 'a', { position: 18 }), (d) => {
      d.decks.CHANCE = [cardId('CHANCE', (e) => e.kind === 'MOVE_BY')]
    })
    s = act(roll(s, 2, 2), { type: 'FINISH_MOVE', playerId: 'a' }) // 22, then back to 19
    s = act(s, { type: 'BUY_PROPERTY', playerId: 'a' })
    expect(s.phase).toBe('ROLL')
  })
})

describe('house rules', () => {
  it('speedMode deals 2 different streets to everyone, for free', () => {
    const lobby = createLobby('a', seats(6), { ...NO_RULES, speedMode: true })
    const s = act(lobby, { type: 'START_GAME', playerId: 'a' }, seededRng(3))
    const dealt = OWNABLE_TILES.filter((i) => s.properties[i].ownerId)
    expect(dealt).toHaveLength(12)
    expect(dealt.every((i) => deedAt(i).kind === 'STREET')).toBe(true)
    for (const p of s.players) {
      expect(dealt.filter((i) => s.properties[i].ownerId === p.id)).toHaveLength(2)
      expect(p.cash).toBe(15000)
    }
    expect(OWNABLE_TILES.some((i) => newGame().properties[i].ownerId)).toBe(false)
  })

  it('freeParkingJackpot collects taxes, card fines and jail fines for whoever parks there', () => {
    let s = landOn(newGame(4, { freeParkingJackpot: true }), 4) // a: 2000 tax
    s = draw(skipTurn(s), 'CHANCE', (e) => e.kind === 'MONEY' && e.amount === -150) // b
    s = setPlayer(skipTurn(s), 'c', { position: 10, inJail: true })
    s = act(s, { type: 'PAY_JAIL_FINE', playerId: 'c' })
    expect(s.jackpot).toBe(2650)
    s = landOn(skipTurn(s), 20) // d
    expect([cash(s, 'd'), s.jackpot]).toEqual([17650, 0])
  })

  it('freeParkingJackpot ignores purchases, and does nothing when off', () => {
    const bought = act(landOn(newGame(4, { freeParkingJackpot: true }), 5), { type: 'BUY_PROPERTY', playerId: 'a' })
    expect(bought.jackpot).toBe(0)
    const s = landOn(skipTurn(landOn(newGame(), 4)), 20)
    expect([cash(s, 'b'), s.jackpot]).toEqual([15000, 0])
  })

  it('doubleGoBonus pays 4M for landing exactly on GO, 2M for passing', () => {
    expect(cash(landOn(newGame(4, { doubleGoBonus: true }), 0), 'a')).toBe(19000)
    expect(cash(landOn(newGame(4, { doubleGoBonus: true }), 1), 'a')).toBe(17000)
    expect(cash(landOn(newGame(), 0), 'a')).toBe(17000)

    const byCard = draw(newGame(4, { doubleGoBonus: true }), 'CHANCE', (e) => e.kind === 'MOVE_TO' && e.tile === 0)
    expect(cash(act(byCard, { type: 'FINISH_MOVE', playerId: 'a' }), 'a')).toBe(19000)
  })
})

describe('random play', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('never gets stuck or breaks the rules (seed %i)', (seed) => {
    const rng = seededRng(seed)
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]
    const rules = { speedMode: seed % 2 === 0, freeParkingJackpot: seed % 3 === 0, doubleGoBonus: seed % 4 === 0 }
    let s = act(createLobby('a', seats(2 + (seed % 5)), { ...NO_RULES, ...rules }), {
      type: 'START_GAME', playerId: 'a',
    }, rng)

    const side = (): TradeSide => ({
      cash: Math.floor(rng() * 4) * 500,
      tiles: rng() < 0.7 ? [pick(OWNABLE_TILES)] : [],
      jailCards: rng() < 0.1 ? 1 : 0,
    })
    /** Every way to play this action type right now, over all players and tiles. */
    const variants = (template: GameAction): GameAction[] =>
      s.players.flatMap(({ id: playerId }): GameAction[] => {
        switch (template.type) {
          case 'PLACE_BID':
            return [{ ...template, playerId, amount: s.auction ? s.auction.highestBid + pick([50, 200, 1000]) : 0 }]
          case 'RESOLVE_AUCTION':
            return [{ ...template, playerId, bidCount: s.auction?.bidCount ?? 0 }]
          case 'PROPOSE_TRADE':
            return Array.from({ length: 20 }, () => ({
              ...template, playerId, toId: pick(s.players).id, give: side(), receive: side(),
            }))
          case 'RESPOND_TRADE':
            return [{ ...template, playerId, tradeId: s.trade?.id ?? '', accept: rng() < 0.7 }]
          default:
            return 'tile' in template
              ? OWNABLE_TILES.map((tile) => ({ ...template, playerId, tile }))
              : [{ ...template, playerId }]
        }
      })

    const played = new Set<string>()
    for (let step = 0; step < 2500 && s.phase !== 'GAME_OVER'; step++) {
      const types = oneOfEach('a').sort(() => rng() - 0.5)
      let legal: GameAction[] = []
      for (const template of types) {
        legal = variants(template).filter((action) => !getActionError(s, action))
        if (legal.length > 0) break
      }
      expect(legal, `stuck in ${s.phase} at step ${step}`).not.toHaveLength(0)
      const action = pick(legal)
      s = applyAction(s, action, rng)
      played.add(action.type)
      expect(brokenInvariants(s), `after ${action.type} at step ${step}`).toEqual([])
    }
    expect(JSON.parse(JSON.stringify(s))).toStrictEqual(s) // survives STATE_SYNC and localStorage
    expect(s.turn).toBeGreaterThan(20)
    expect(played.size).toBeGreaterThan(12)
  })
})
