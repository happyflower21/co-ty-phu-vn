import { describe, expect, it } from 'vitest'
import { BOARD, deedAt, OWNABLE_TILES, setOf } from '../boardData'
import { CARDS } from '../cardsData'
import {
  applyAction,
  buyoutPrice,
  completeColors,
  createLobby,
  getActionError,
  getFinalRankings,
  getRent,
  isMonopoly,
  mortgageValue,
  netWorth,
  OFFERS_PER_TURN,
  purchasePrice,
  unmortgageCost,
} from '../reducer'
import type { DeckKind, GameAction, GameEvent, GameState, Level, Phase, TradeSide } from '../types'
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
  SURVIVAL,
} from './helpers'

const LANDMARK = 39 // 550k, rent 150, same set as tile 37 (450k)

const cash = (s: GameState, id: string) => player(s, id).cash

const EMPTY: TradeSide = { cash: 0, tiles: [], jailCards: 0 }

/** One of each action, with a payload that makes sense for tile 39. */
const oneOfEach = (playerId: string): GameAction[] => [
  { type: 'START_GAME', playerId },
  { type: 'ROLL_DICE', playerId },
  { type: 'FINISH_MOVE', playerId },
  { type: 'BUY_PROPERTY', playerId },
  { type: 'DECLINE_BUY', playerId },
  { type: 'SKIP_UPGRADE', playerId },
  { type: 'BUYOUT_PROPERTY', playerId },
  { type: 'DECLINE_BUYOUT', playerId },
  { type: 'PLACE_BID', playerId, amount: 500 },
  { type: 'PASS_BID', playerId },
  { type: 'RESOLVE_AUCTION', playerId, bidCount: 0 },
  { type: 'BUILD_HOUSE', playerId, tile: LANDMARK },
  { type: 'SELL_HOUSE', playerId, tile: LANDMARK },
  { type: 'MORTGAGE', playerId, tile: LANDMARK },
  { type: 'UNMORTGAGE', playerId, tile: LANDMARK },
  { type: 'PROPOSE_TRADE', playerId, toId: 'a', give: { ...EMPTY, cash: 100 }, receive: EMPTY },
  { type: 'RESPOND_TRADE', playerId, tradeId: '1-1', accept: true },
  { type: 'COUNTER_TRADE', playerId, tradeId: '1-1', give: EMPTY, receive: { ...EMPTY, cash: 100 } },
  { type: 'PAY_JAIL_FINE', playerId },
  { type: 'USE_JAIL_CARD', playerId },
  { type: 'APPLY_FESTIVAL', playerId, tile: LANDMARK },
  { type: 'APPLY_BLACKOUT', playerId, tile: LANDMARK },
  { type: 'DECLARE_BANKRUPTCY', playerId },
  { type: 'END_TURN', playerId },
  { type: 'END_BY_TIMEOUT', playerId },
]

describe('board and card data', () => {
  it('has the 40 tiles of the spec, in order', () => {
    const streets = BOARD.flatMap((t, i) => (t.kind === 'STREET' ? [[i, t.name, t.price]] : []))
    expect(BOARD).toHaveLength(40)
    expect(streets).toEqual([
      [1, 'Lào Cai', 60], [3, 'Hà Giang', 80],
      [6, 'Ninh Bình', 100], [8, 'Hạ Long', 100], [9, 'Hải Phòng', 120],
      [11, 'Huế', 140], [13, 'Hội An', 140], [14, 'Đà Nẵng', 160],
      [16, 'Quy Nhơn', 180], [18, 'Nha Trang', 180], [19, 'Đà Lạt', 200],
      [21, 'Cần Thơ', 220], [23, 'Vũng Tàu', 220], [24, 'Phú Quốc', 250],
      [26, 'Thủ Đức', 270], [27, 'Thảo Điền', 270], [29, 'Cầu Giấy', 300],
      [31, 'Tây Hồ', 340], [32, 'Phố đi bộ Nguyễn Huệ', 340], [34, 'Chợ Bến Thành', 380],
      [37, 'Hồ Hoàn Kiếm', 450], [39, 'Landmark 81', 550],
    ])
    const at = (kind: string) => BOARD.flatMap((t, i) => (t.kind === kind ? [i] : []))
    expect(at('STATION')).toEqual([5, 15, 25, 35])
    expect(at('UTILITY')).toEqual([12, 28])
    expect(at('CHANCE')).toEqual([7, 22, 36])
    expect(at('FORTUNE')).toEqual([2, 17, 33])
    expect(['GO', 'JAIL', 'FREE_PARKING', 'GO_TO_JAIL'].map((kind) => at(kind))).toEqual([[0], [10], [20], [30]])
    expect([BOARD[4], BOARD[38]]).toMatchObject([{ amount: 200 }, { amount: 150 }])
    expect([5, 15, 25, 35, 12, 28].map((i) => deedAt(i).price)).toEqual([200, 200, 200, 200, 180, 180])
  })

  it.each([
    [[1, 3], [40, 60, 100], [15, 50, 120, 240], [20, 60, 130, 270]],
    [[6, 8, 9], [60, 90, 140], [25, 80, 180, 340], [30, 90, 200, 380]],
    [[11, 13, 14], [80, 120, 190], [35, 110, 250, 460], [40, 120, 280, 520]],
    [[16, 18, 19], [110, 160, 240], [45, 150, 330, 600], [50, 170, 370, 670]],
    [[21, 23, 24], [140, 200, 300], [60, 200, 420, 760], [70, 220, 470, 850]],
    [[26, 27, 29], [170, 250, 380], [75, 250, 540, 950], [80, 280, 600, 1060]],
    [[31, 32, 34], [220, 320, 480], [95, 320, 680, 1200], [110, 360, 760, 1340]],
    [[37, 39], [280, 420, 650], [130, 420, 900, 1600], [150, 470, 1010, 1790]],
  ])('has the building costs and rents of the spec on tiles %j', (tiles, buildCosts, rents, topRents) => {
    expect(setOf(tiles[0])).toEqual(tiles)
    const expected = tiles.map((_, i) => ({ buildCosts, rents: i === tiles.length - 1 ? topRents : rents }))
    expect(tiles.map((i) => deedAt(i))).toMatchObject(expected)
  })

  it('splits sets into 2 or 3 streets', () => {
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

  it('keeps the amounts on the cards in proportion to 2M of starting cash', () => {
    for (const { effect } of CARDS) {
      if (effect.kind === 'MONEY') {
        expect([50, 100, 150, 200, 250, 300]).toContain(Math.abs(effect.amount))
      }
      if (effect.kind === 'MONEY_EACH') expect(Math.abs(effect.amount)).toBe(50)
      if (effect.kind === 'REPAIR') expect(effect).toMatchObject({ perHouse: 30, perHotel: 100 })
    }
  })
})

describe('starting the game', () => {
  it('gives everyone 2M on GO and lets the first seat roll', () => {
    const s = newGame(3)
    expect(s.players.map((p) => [p.cash, p.position])).toEqual([[2000, 0], [2000, 0], [2000, 0]])
    expect([s.phase, current(s)]).toEqual(['ROLL', 'a'])
  })

  it.each([3000, 5000] as const)('gives everyone %i when the room is set to that', (startingCash) => {
    expect(newGame(2, { startingCash }).players.map((p) => p.cash)).toEqual([startingCash, startingCash])
  })

  it('is up to the host, with 2 to 4 players', () => {
    const lobby = (count: number) => createLobby('a', seats(count), NO_RULES)
    expectRefused(lobby(3), { type: 'START_GAME', playerId: 'b' })
    expectRefused(lobby(1), { type: 'START_GAME', playerId: 'a' })
    expectRefused(lobby(5), { type: 'START_GAME', playerId: 'a' })
    expect(act(lobby(4), { type: 'START_GAME', playerId: 'a' }).phase).toBe('ROLL')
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
    COUNTER_TRADE: ['anyone', MANAGE],
    PROPOSE_TRADE: ['active', MANAGE],
    BUILD_HOUSE: ['active', ['ROLL', 'ACTION', 'END_TURN']],
    UNMORTGAGE: ['active', MANAGE],
    SELL_HOUSE: ['active', RAISE_CASH],
    MORTGAGE: ['active', RAISE_CASH],
    ROLL_DICE: ['active', ['ROLL']],
    PAY_JAIL_FINE: ['active', ['ROLL']],
    USE_JAIL_CARD: ['active', ['ROLL']],
    FINISH_MOVE: ['active', ['MOVING']],
    BUY_PROPERTY: ['active', ['ACTION']],
    DECLINE_BUY: ['active', ['ACTION']],
    SKIP_UPGRADE: ['active', ['ACTION']],
    BUYOUT_PROPERTY: ['active', ['ACTION']],
    DECLINE_BUYOUT: ['active', ['ACTION']],
    APPLY_FESTIVAL: ['active', ['ACTION']],
    APPLY_BLACKOUT: ['active', ['ACTION']],
    DECLARE_BANKRUPTCY: ['active', ['DEBT_RESOLUTION']],
    END_TURN: ['active', ['END_TURN']],
    END_BY_TIMEOUT: ['host', ['ROLL', 'ACTION', 'AUCTION', 'DEBT_RESOLUTION', 'END_TURN']],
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
    const buying = landOn(newGame(), LANDMARK)
    const upgrading = landOn(trading, LANDMARK)
    const built = own(trading, 'a', [LANDMARK], { level: 1 })
    const pawned = own(trading, 'a', [LANDMARK], { mortgaged: true })
    const lighting = draw(trading, 'CHANCE', (e) => e.kind === 'FESTIVAL')
    const darkening = draw(own(newGame(), 'b', [LANDMARK]), 'CHANCE', (e) => e.kind === 'BLACKOUT')
    const auction = act(buying, { type: 'DECLINE_BUY', playerId: 'a' })
    const garbage: [GameState, object][] = [
      [trading, {}],
      [trading, { type: 'toString', playerId: 'a' }],
      [trading, { type: '__proto__', playerId: 'a' }],
      // The right tile, but not as a number, would be found just the same.
      ...[undefined, null, -1, 2, 999, 1.5, 'x', '__proto__', {}, '39', [LANDMARK], { toString: 1 }].flatMap((tile): [GameState, object][] => [
        [trading, { type: 'MORTGAGE', playerId: 'a', tile }],
        [upgrading, { type: 'BUILD_HOUSE', playerId: 'a', tile }],
        [built, { type: 'SELL_HOUSE', playerId: 'a', tile }],
        [pawned, { type: 'UNMORTGAGE', playerId: 'a', tile }],
        [lighting, { type: 'APPLY_FESTIVAL', playerId: 'a', tile }],
        [darkening, { type: 'APPLY_BLACKOUT', playerId: 'a', tile }],
      ]),
      ...[null, -1, 0.5, NaN, Infinity, '1', true, [], {}].map(
        (level): [GameState, object] => [buying, { type: 'BUY_PROPERTY', playerId: 'a', level }],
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
    const offered = act(trading, {
      type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b',
      give: { ...EMPTY, tiles: [LANDMARK] }, receive: { ...EMPTY, cash: 100 },
    })
    for (const accept of [undefined, null, 'false', 1, {}]) {
      for (const playerId of ['a', 'b']) garbage.push([offered, { type: 'RESPOND_TRADE', playerId, tradeId: offered.trade!.id, accept }])
    }
    for (const [s, action] of garbage) expectRefused(s, action as GameAction)
  })
})

describe('moving around the board', () => {
  it('walks only once the move is finished, and pays 300k for passing GO', () => {
    const start = setPlayer(newGame(), 'a', { position: 38 })
    const rolling = act(start, { type: 'ROLL_DICE', playerId: 'a' }, seededRng(1))
    expect(rolling.phase).toBe('MOVING')
    expect(player(rolling, 'a').position).toBe(38)
    expect(rolling.pendingSteps).toBe(rolling.dice![0] + rolling.dice![1])

    const landed = roll(start, 1, 2)
    expect(player(landed, 'a').position).toBe(1)
    expect(cash(landed, 'a')).toBe(2300)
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
    expect(player(s, 'a')).toMatchObject({ position: 10, inJail: true, cash: 1800 }) // no GO bonus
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
    expect(player(s, 'a')).toMatchObject({ position: 10, inJail: true, cash: 2000 })
    expect(s.phase).toBe('END_TURN')
  })

  it('opens on a double, which does not earn another roll', () => {
    const s = roll(jailed({ jailTurns: 1 }), 5, 5)
    expect(player(s, 'a')).toMatchObject({ position: 20, inJail: false, jailTurns: 0, cash: 2000 })
    expect(s.phase).toBe('END_TURN')
  })

  it('keeps the player in after a failed roll', () => {
    const s = roll(jailed(), 1, 2)
    expect(player(s, 'a')).toMatchObject({ position: 10, inJail: true, jailTurns: 1 })
    expect(s.phase).toBe('END_TURN')
  })

  it('opens for 100k, then the player rolls as usual', () => {
    let s = act(jailed({ jailTurns: 2 }), { type: 'PAY_JAIL_FINE', playerId: 'a' })
    expect(player(s, 'a')).toMatchObject({ inJail: false, jailTurns: 0, cash: 1900 })
    s = roll(s, 5, 5)
    expect([player(s, 'a').position, s.phase]).toEqual([20, 'ROLL'])
    expectRefused(jailed({ cash: 99 }), { type: 'PAY_JAIL_FINE', playerId: 'a' })
    expectRefused(newGame(), { type: 'PAY_JAIL_FINE', playerId: 'a' })
  })

  it('opens for a card, which is used up', () => {
    const jailCards = [cardId('CHANCE', (e) => e.kind === 'JAIL_FREE')]
    const s = act(jailed({ jailCards }), { type: 'USE_JAIL_CARD', playerId: 'a' })
    expect(player(s, 'a')).toMatchObject({ inJail: false, jailCards: [], cash: 2000 })
    expect(s.phase).toBe('ROLL')
    expectRefused(jailed(), { type: 'USE_JAIL_CARD', playerId: 'a' })
    expectRefused(setPlayer(newGame(), 'a', { jailCards }), { type: 'USE_JAIL_CARD', playerId: 'a' })
  })

  it('charges 100k on the third failed roll and lets the player go', () => {
    const s = roll(jailed({ jailTurns: 2 }), 1, 2)
    expect(player(s, 'a')).toMatchObject({ position: 13, inJail: false, jailTurns: 0, cash: 1900 })
    expect(s.phase).toBe('ACTION')
  })

  it('waits for a player who has to raise the forced 100k, then resumes the walk', () => {
    let s = roll(own(jailed({ jailTurns: 2, cash: 50 }), 'a', [LANDMARK]), 1, 2)
    expect([s.phase, player(s, 'a').position]).toEqual(['DEBT_RESOLUTION', 10])
    s = act(s, { type: 'MORTGAGE', playerId: 'a', tile: LANDMARK })
    expect([s.phase, cash(s, 'a')]).toEqual(['MOVING', 50 + 280 - 100])
    s = act(s, { type: 'FINISH_MOVE', playerId: 'a' })
    expect([s.phase, player(s, 'a').position]).toEqual(['ACTION', 13])
  })

  it('passes the turn when the forced 100k bankrupts the player', () => {
    let s = roll(jailed({ jailTurns: 2, cash: 50 }), 1, 2)
    s = act(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect([s.phase, current(s), s.pendingSteps]).toEqual(['ROLL', 'b', null])
  })

  it('does not stop the prisoner from collecting rent', () => {
    let s = own(setPlayer(newGame(), 'b', { position: 10, inJail: true }), 'b', [LANDMARK])
    s = landOn(s, LANDMARK)
    expect(cash(s, 'b')).toBe(2150)
  })
})

describe('buying', () => {
  it('takes the price and hands over the deed', () => {
    const s = act(landOn(newGame(), LANDMARK), { type: 'BUY_PROPERTY', playerId: 'a' })
    expect([cash(s, 'a'), s.phase]).toEqual([1450, 'END_TURN'])
    expect(s.properties[LANDMARK]).toMatchObject({ ownerId: 'a', level: 0 })
  })

  it('builds a small house or a villa right away, for 20% and 35% on top', () => {
    const buy = (level: 0 | 1 | 2) => act(landOn(newGame(), LANDMARK), { type: 'BUY_PROPERTY', playerId: 'a', level })
    const bought = ([0, 1, 2] as const).map((level) => [cash(buy(level), 'a'), buy(level).properties[LANDMARK].level])
    expect(bought).toEqual([
      [2000 - 550, 0],
      [2000 - 550 - 340, 1], // 280 x 1.2 = 336
      [2000 - 550 - 340 - 570, 2], // 420 x 1.35 = 567
    ])
    expect(buy(2).phase).toBe('END_TURN')
  })

  it.each([
    [1, 60, 110, 190], [6, 100, 170, 290], [11, 140, 240, 400], [16, 180, 310, 530], [21, 220, 390, 660],
    [26, 270, 470, 810], [31, 340, 600, 1030], [37, 450, 790, 1360], [LANDMARK, 550, 890, 1460],
  ])('asks for tile %i, with its first levels: %i, %i and %i', (tile, ...prices) => {
    expect([0, 1, 2].map((level) => purchasePrice(tile, level))).toEqual(prices)
  })

  it('never includes a hotel, nor any building on a station or company', () => {
    const buy = (tile: number, level: unknown) => [
      landOn(setPlayer(newGame(), 'a', { cash: 9000 }), tile),
      { type: 'BUY_PROPERTY', playerId: 'a', level } as GameAction,
    ] as const
    expectRefused(...buy(LANDMARK, 3), 'Lúc mua đất chỉ xây sẵn được tối đa Cấp 2.')
    for (const tile of [5, 12]) for (const level of [1, 2]) {
      expectRefused(...buy(tile, level), 'Chỉ xây được nhà trên ô đất có màu.')
    }
  })

  it('has to be paid in full, building included', () => {
    const s = landOn(setPlayer(newGame(), 'a', { cash: 1459 }), LANDMARK)
    expectRefused(s, { type: 'BUY_PROPERTY', playerId: 'a', level: 2 }, 'Bạn không đủ tiền mặt.')
    expect(cash(act(s, { type: 'BUY_PROPERTY', playerId: 'a', level: 1 }), 'a')).toBe(1459 - 890)
  })

  it('lets a player who is short of cash pawn a deed first', () => {
    let s = landOn(own(setPlayer(newGame(), 'a', { cash: 450 }), 'a', [5]), LANDMARK)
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
    s = bid(s, 'b', 100)
    s = bid(s, 'c', 120)
    s = bid(s, 'a', 150) // the player who declined may bid too
    s = pass(s, 'd')
    s = bid(s, 'b', 200)
    expect(s.auction).toMatchObject({ highestBid: 200, highestBidderId: 'b', bidCount: 4 })
    s = pass(pass(s, 'c'), 'a')
    expect(s.auction).toBeNull()
    expect(s.properties[LANDMARK]).toMatchObject({ ownerId: 'b', level: 0 })
    expect(s.players.map((p) => p.cash)).toEqual([2000, 1800, 2000, 2000])
    expect([s.phase, current(s)]).toEqual(['END_TURN', 'a'])
  })

  it('refuses low, unaffordable and out-of-place bids', () => {
    let s = open(setPlayer(newGame(), 'c', { cash: 125 }))
    expectRefused(s, { type: 'PLACE_BID', playerId: 'b', amount: 19 })
    s = bid(s, 'b', 100)
    expectRefused(s, { type: 'PLACE_BID', playerId: 'c', amount: 100 })
    expectRefused(s, { type: 'PLACE_BID', playerId: 'c', amount: 119 })
    expectRefused(s, { type: 'PLACE_BID', playerId: 'c', amount: 126 }, 'Bạn không đủ tiền mặt.')
    expectRefused(s, { type: 'PLACE_BID', playerId: 'b', amount: 200 }) // already leading
    expectRefused(s, { type: 'PASS_BID', playerId: 'b' }) // the leader cannot back out
    s = pass(s, 'd')
    expectRefused(s, { type: 'PLACE_BID', playerId: 'd', amount: 200 }) // out is out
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
    s = bid(s, 'd', 20)
    expect([s.phase, s.properties[LANDMARK].ownerId, cash(s, 'd')]).toEqual(['END_TURN', 'd', 1980])
  })

  it('ends when the host reports that time is up', () => {
    let s = bid(open(), 'b', 100)
    expectRefused(s, { type: 'RESOLVE_AUCTION', playerId: 'b', bidCount: 1 }) // not the host
    expectRefused(s, { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 0 }) // timer from before the bid
    s = act(s, { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 1 })
    expect([s.phase, s.properties[LANDMARK].ownerId, cash(s, 'b')]).toEqual(['END_TURN', 'b', 1900])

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
    const after = landOn(setPlayer(s, 'a', { cash: 5000 }), tile)
    expect(cash(after, 'a') + cash(after, 'b')).toBe(7000)
    expect(after.debts).toEqual([])
    return cash(after, 'b') - 2000
  }

  it.each([
    ['one street', [LANDMARK], {}, 150],
    ['one street with a small house', [LANDMARK], { level: 1 }, 470],
    ['one street with a villa', [LANDMARK], { level: 2 }, 1010],
    ['a mortgaged street', [37, LANDMARK], { mortgaged: true }, 0],
  ] as const)('charges for %s', (_, tiles, patch, rent) => {
    expect(paidOn(LANDMARK, own(newGame(), 'b', [...tiles], patch))).toBe(rent)
  })

  it('doubles for a monopoly at every level', () => {
    const paid = ([0, 1, 2, 3] as const).map((level) => paidOn(LANDMARK, own(newGame(), 'b', [37, LANDMARK], { level })))
    expect(paid).toEqual([300, 940, 2020, 3580])
  })

  it('still doubles a full set when only the other street is mortgaged', () => {
    const s = own(own(newGame(), 'b', [LANDMARK]), 'b', [37], { mortgaged: true })
    expect(paidOn(LANDMARK, s)).toBe(300)
  })

  it('calls it a monopoly only when one player has every street of a color', () => {
    const s = own(own(newGame(), 'b', [37, LANDMARK, 5, 15, 25, 35, 12, 28, 1]), 'c', [3])
    expect(OWNABLE_TILES.filter((i) => isMonopoly(s, i))).toEqual([37, LANDMARK])
  })

  it.each([
    [[5], 50],
    [[5, 15], 100],
    [[5, 15, 25], 200],
    [[5, 15, 25, 35], 400],
  ])('grows with the number of stations: %j', (tiles, rent) => {
    expect(paidOn(5, own(newGame(), 'b', tiles))).toBe(rent)
  })

  it('multiplies the dice for utilities: x15 for one, x35 for both', () => {
    expect(paidOn(12, own(newGame(), 'b', [12]))).toBe(3 * 15)
    expect(paidOn(12, own(newGame(), 'b', [12, 28]))).toBe(3 * 35)
  })

  it('is free on your own land, even without a đồng in hand', () => {
    const s = landOn(own(setPlayer(newGame(), 'a', { cash: 0 }), 'a', [LANDMARK]), LANDMARK)
    expect([cash(s, 'a'), s.phase, s.debts]).toEqual([0, 'END_TURN', []])
  })
})

describe('houses', () => {
  const tile = (
    type: 'BUILD_HOUSE' | 'SELL_HOUSE' | 'MORTGAGE' | 'UNMORTGAGE',
    index: number,
  ): GameAction => ({ type, playerId: 'a', tile: index })
  const skip: GameAction = { type: 'SKIP_UPGRADE', playerId: 'a' }
  const lone = own(newGame(), 'a', [LANDMARK])
  const set = own(newGame(), 'a', [37, LANDMARK])

  describe('where the player stands', () => {
    it('go up at the base price, as far as the villa without a monopoly', () => {
      let s = landOn(lone, LANDMARK)
      expect([s.phase, s.choice]).toEqual(['ACTION', 'UPGRADE'])
      s = act(s, tile('BUILD_HOUSE', LANDMARK))
      expect([s.properties[LANDMARK].level, cash(s, 'a'), s.phase]).toEqual([1, 2000 - 280, 'ACTION'])
      s = act(s, tile('BUILD_HOUSE', LANDMARK))
      expect([s.properties[LANDMARK].level, cash(s, 'a'), s.phase]).toEqual([2, 2000 - 280 - 420, 'END_TURN'])
    })

    it('go up to the hotel with a monopoly', () => {
      let s = landOn(own(set, 'a', [LANDMARK], { level: 2 }), LANDMARK)
      s = act(s, tile('BUILD_HOUSE', LANDMARK))
      expect([s.properties[LANDMARK].level, cash(s, 'a'), s.phase]).toEqual([3, 2000 - 650, 'END_TURN'])
    })

    it('can be left as they are, which gives back the roll of a double', () => {
      const s = act(roll(setPlayer(lone, 'a', { position: 35 }), 2, 2), skip)
      expect([s.phase, s.choice, s.properties[LANDMARK].level, cash(s, 'a')]).toEqual(['ROLL', null, 0, 2000])
      expectRefused(s, skip)
    })

    it.each([
      ['a hotel', own(set, 'a', [LANDMARK], { level: 3 }), LANDMARK],
      ['a villa outside a monopoly', own(lone, 'a', [LANDMARK], { level: 2 }), LANDMARK],
      ['a mortgaged street', own(lone, 'a', [LANDMARK], { mortgaged: true }), LANDMARK],
      ['too little cash', setPlayer(lone, 'a', { cash: 279 }), LANDMARK],
      ['a station', own(newGame(), 'a', [5]), 5],
    ])('are not offered on %s', (_, s, index) => {
      expect(landOn(s, index).phase).toBe('END_TURN')
    })

    it('are the only thing to decide there', () => {
      const s = landOn(set, LANDMARK)
      const here = 'Lúc này chỉ nâng cấp được ô bạn vừa dừng.'
      expectRefused(s, tile('BUILD_HOUSE', 37), here)
      for (const type of ['BUY_PROPERTY', 'DECLINE_BUY', 'END_TURN', 'ROLL_DICE'] as const) {
        expectRefused(s, { type, playerId: 'a' })
      }
      expectRefused(s, tile('MORTGAGE', LANDMARK))
      // Nor may anything be built while another decision is due.
      expectRefused(landOn(set, 5), tile('BUILD_HOUSE', LANDMARK), here)
      expectRefused(landOn(set, 5), skip)
    })

    it('stay below the hotel without a monopoly, even if the choice came up by mistake', () => {
      const s = edit(landOn(lone, LANDMARK), (d) => void (d.properties[LANDMARK].level = 2))
      expectRefused(s, tile('BUILD_HOUSE', LANDMARK), 'Phải có đủ bộ màu mới xây được khách sạn.')
    })
  })

  describe('anywhere else', () => {
    it.each(['ROLL', 'END_TURN'] as const)('go up on every street of a monopoly, in any order, in %s', (phase) => {
      let s = setPlayer(edit(set, (d) => void Object.assign(d, { phase, canRoll: phase === 'ROLL' })), 'a', { cash: 3000 })
      for (const index of [37, 37, 37, LANDMARK, LANDMARK, LANDMARK]) s = act(s, tile('BUILD_HOUSE', index))
      expect([s.properties[37].level, s.properties[LANDMARK].level]).toEqual([3, 3])
      expect([cash(s, 'a'), s.phase]).toEqual([3000 - 2 * (280 + 420 + 650), phase])
      expectRefused(s, tile('BUILD_HOUSE', 37), 'Ô này đã có khách sạn.')
    })

    it('need the full set, an unmortgaged street, and cash', () => {
      const incomplete = 'Chưa đủ bộ màu thì chỉ nâng cấp được khi dừng ở ô này.'
      expectRefused(lone, tile('BUILD_HOUSE', LANDMARK), incomplete)
      expectRefused(own(lone, 'a', [LANDMARK], { level: 2 }), tile('BUILD_HOUSE', LANDMARK), 'Phải có đủ bộ màu mới xây được khách sạn.')
      expectRefused(own(set, 'b', [37]), tile('BUILD_HOUSE', LANDMARK), incomplete)
      expectRefused(own(set, 'b', [37]), tile('BUILD_HOUSE', 37), 'Ô này không phải của bạn.')
      expectRefused(own(set, 'a', [LANDMARK], { mortgaged: true }), tile('BUILD_HOUSE', LANDMARK), 'Phải chuộc ô này trước khi xây.')
      expectRefused(own(newGame(), 'a', [5, 15, 25, 35]), tile('BUILD_HOUSE', 5), 'Chỉ xây được nhà trên ô đất có màu.')
      expectRefused(setPlayer(set, 'a', { cash: 279 }), tile('BUILD_HOUSE', LANDMARK), 'Bạn không đủ tiền mặt.')
      expect(act(own(set, 'a', [37], { mortgaged: true }), tile('BUILD_HOUSE', LANDMARK)).properties[LANDMARK].level).toBe(1)
    })
  })

  it('are sold one level at a time for half of the base price, whatever was paid for them', () => {
    let s = act(landOn(newGame(), LANDMARK), { type: 'BUY_PROPERTY', playerId: 'a', level: 2 })
    s = setPlayer(own(s, 'a', [37]), 'a', { cash: 650 })
    s = act(s, tile('BUILD_HOUSE', LANDMARK))
    const income = [3, 2, 1].map(() => {
      const before = cash(s, 'a')
      s = act(s, tile('SELL_HOUSE', LANDMARK))
      return cash(s, 'a') - before
    })
    expect(income).toEqual([330, 210, 140]) // of 650, 420 and 280
    expect(s.properties[LANDMARK]).toMatchObject({ ownerId: 'a', level: 0 })
    expectRefused(s, tile('SELL_HOUSE', LANDMARK), 'Ô này không có nhà để bán.')
  })

  it('mortgage pays 50% and costs 55% to lift, rounded to 10k', () => {
    let s = act(set, tile('MORTGAGE', 37))
    expect([cash(s, 'a'), s.properties[37].mortgaged]).toEqual([2230, true])
    expectRefused(s, tile('MORTGAGE', 37))
    expectRefused(setPlayer(s, 'a', { cash: 249 }), tile('UNMORTGAGE', 37))
    s = act(s, tile('UNMORTGAGE', 37))
    expect([cash(s, 'a'), s.properties[37].mortgaged]).toEqual([1980, false])
    expectRefused(s, tile('UNMORTGAGE', 37))
  })

  it('never makes pawning a deed profitable', () => {
    for (const i of OWNABLE_TILES) {
      const { price } = deedAt(i)
      const [pawned, redeemed] = [mortgageValue(i), unmortgageCost(i)]
      expect([pawned % 10, redeemed % 10]).toEqual([0, 0])
      expect(redeemed).toBeGreaterThan(pawned)
      expect(Math.abs(pawned * 2 - price)).toBeLessThanOrEqual(10)
      expect(Math.ceil((price * 55) / 1000)).toBe(redeemed / 10)
    }
  })

  it('block the mortgage of their own street only', () => {
    const s = own(set, 'a', [37], { level: 1 })
    expectRefused(s, tile('MORTGAGE', 37), 'Phải bán hết nhà trên ô này trước khi thế chấp.')
    expect(act(s, tile('MORTGAGE', LANDMARK)).properties[LANDMARK].mortgaged).toBe(true)
  })
})

describe('buyout', () => {
  const accept: GameAction = { type: 'BUYOUT_PROPERTY', playerId: 'a' }
  const decline: GameAction = { type: 'DECLINE_BUYOUT', playerId: 'a' }
  const theirs = (tile: number, level: Level = 0) => own(newGame(), 'b', [tile], { level })

  it.each<[tile: number, level: Level, price: number]>([
    [13, 0, 210], // 140
    [13, 1, 330], // 140 + 80
    [13, 2, 510], // 140 + 80 + 120
    [1, 0, 90],
    [LANDMARK, 0, 830], // 825, rounded
    [LANDMARK, 2, 1880], // 1875, rounded
  ])('costs 1.5 times the land and the base price of what stands on it (tile %i, level %i)', (tile, level, price) => {
    expect(buyoutPrice(theirs(tile, level), tile)).toBe(price)
  })

  it('is offered once the rent is paid, to who still has enough cash', () => {
    const land = (money: number) => landOn(setPlayer(theirs(LANDMARK), 'a', { cash: money }), LANDMARK)
    const s = land(150 + 830)
    expect([s.phase, s.choice, cash(s, 'a'), cash(s, 'b')]).toEqual(['ACTION', 'BUYOUT', 830, 2150])
    const short = land(150 + 829)
    expect([short.phase, short.choice, cash(short, 'a')]).toEqual(['END_TURN', null, 829])
  })

  it('pays the owner and takes the street over as it stands', () => {
    const s = act(landOn(own(theirs(13, 2), 'b', [13], { festivalUntil: 9 }), 13), accept)
    expect(s.properties[13]).toMatchObject({ ownerId: 'a', level: 2, festivalUntil: 9 })
    const rent = 250 * 2 // festival
    expect([cash(s, 'a'), cash(s, 'b')]).toEqual([2000 - rent - 510, 2000 + rent + 510])
    expect([s.phase, s.choice]).toEqual(['END_TURN', null])
  })

  it('can be declined, and gives back the roll of a double either way', () => {
    const landed = roll(setPlayer(theirs(13), 'a', { position: 9 }), 2, 2)
    const s = act(landed, decline)
    expect([s.phase, s.choice, s.properties[13].ownerId, cash(s, 'a')]).toEqual(['ROLL', null, 'b', 1965])
    expect(act(landed, accept).phase).toBe('ROLL')
    expectRefused(s, accept)
    expectRefused(s, decline)
  })

  it.each([
    ['a hotel', own(newGame(), 'b', [37, LANDMARK], { level: 3 }), LANDMARK],
    ['a mortgaged street', own(newGame(), 'b', [LANDMARK], { mortgaged: true }), LANDMARK],
    ['a station', own(newGame(), 'b', [5]), 5],
    ['a company', own(newGame(), 'b', [12]), 12],
  ])('is not possible for %s', (_, s, tile) => {
    const landed = landOn(setPlayer(s, 'a', { cash: 9000 }), tile)
    expect([landed.phase, landed.choice]).toEqual(['END_TURN', null])
  })

  it('is possible without any rent during a blackout', () => {
    const s = landOn(own(setPlayer(newGame(), 'a', { cash: 830 }), 'b', [LANDMARK], { blackoutUntil: 9 }), LANDMARK)
    expect([s.choice, cash(s, 'a')]).toEqual(['BUYOUT', 830])
  })

  it('is not offered to who had to raise cash for the rent', () => {
    let s = own(setPlayer(theirs(6), 'a', { cash: 10 }), 'a', [37], { level: 2 })
    s = act(landOn(s, 6), { type: 'SELL_HOUSE', playerId: 'a', tile: 37 }) // 25k rent, 150k to take it over
    expect([s.phase, cash(s, 'a')]).toEqual(['END_TURN', 10 + 210 - 25])
  })

  it('breaks a monopoly up, while the hotel next door stays where it is', () => {
    let s = own(own(setPlayer(newGame(), 'a', { cash: 9000 }), 'b', [37], { level: 3 }), 'b', [LANDMARK], { level: 1 })
    expect(getRent(s, 37)).toBe(3200)
    s = act(landOn(s, LANDMARK), accept)
    expect([s.properties[37].level, getRent(s, 37), getRent(s, LANDMARK)]).toEqual([3, 1600, 470])
    expect(brokenInvariants(s)).toEqual([])
    const theirTurn = skipTurn(s)
    const sold = act(theirTurn, { type: 'SELL_HOUSE', playerId: 'b', tile: 37 })
    expectRefused(sold, { type: 'BUILD_HOUSE', playerId: 'b', tile: 37 }, 'Phải có đủ bộ màu mới xây được khách sạn.')
  })

  it('is the only thing to decide there', () => {
    const s = landOn(own(theirs(LANDMARK), 'a', [5]), LANDMARK)
    for (const type of ['BUY_PROPERTY', 'DECLINE_BUY', 'SKIP_UPGRADE', 'END_TURN', 'ROLL_DICE'] as const) {
      expectRefused(s, { type, playerId: 'a' })
    }
    expectRefused(s, { type: 'BUILD_HOUSE', playerId: 'a', tile: LANDMARK }, 'Ô này không phải của bạn.')
    expectRefused(s, { type: 'MORTGAGE', playerId: 'a', tile: 5 }, 'Hãy hoàn tất lựa chọn đang chờ trước đã.')
  })
})

describe('winning with three colors', () => {
  const BROWN = [1, 3]
  const BLUE = [37, LANDMARK]
  const won = (s: GameState) => [s.phase, s.winnerId, s.endReason]
  const byColors = (id: string) => ['GAME_OVER', id, 'TRIPLE_MONOPOLY']
  /** Two colors in hand, and one street short of the third. */
  const almost = own(newGame(), 'a', [...BROWN, ...BLUE, 6, 8])

  it('takes effect the moment the last street is bought', () => {
    const s = act(landOn(almost, 9), { type: 'BUY_PROPERTY', playerId: 'a' })
    expect(won(s)).toEqual(byColors('a'))
    expect(completeColors(s, 'a')).toEqual(['BROWN', 'LIGHT_BLUE', 'DARK_BLUE'])
    for (const action of oneOfEach('a')) expectRefused(s, action)
  })

  it('works for a street from an auction, a buyout, a trade or a bankrupt player, too', () => {
    const auction = act(landOn(almost, 9), { type: 'DECLINE_BUY', playerId: 'a' })
    const bid = act(auction, { type: 'PLACE_BID', playerId: 'a', amount: 20 })
    expect(won(act(bid, { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 1 }))).toEqual(byColors('a'))

    const lastOne = own(almost, 'b', [9])
    expect(won(act(landOn(lastOne, 9), { type: 'BUYOUT_PROPERTY', playerId: 'a' }))).toEqual(byColors('a'))

    const offer = act(lastOne, {
      type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b', give: { ...EMPTY, cash: 500 }, receive: { ...EMPTY, tiles: [9] },
    })
    expect(won(act(offer, { type: 'RESPOND_TRADE', playerId: 'b', tradeId: '1-1', accept: true }))).toEqual(byColors('a'))

    const broke = landOn(skipTurn(setPlayer(lastOne, 'b', { cash: 0 })), 34)
    const owing = edit(broke, (d) => void Object.assign(d, { phase: 'DEBT_RESOLUTION', choice: null, debts: [{ debtorId: 'b', creditorId: 'a', amount: 9000 }] }))
    expect(won(act(owing, { type: 'DECLARE_BANKRUPTCY', playerId: 'b' }))).toEqual(byColors('a'))
  })

  it('is not the reason when the winner is simply the last one left', () => {
    const duel = own(own(newGame(2), 'a', [...BROWN, ...BLUE, 6, 8]), 'b', [9])
    const broke = landOn(skipTurn(setPlayer(own(duel, 'a', [LANDMARK], { level: 3 }), 'b', { cash: 0 })), LANDMARK)
    const s = act(broke, { type: 'DECLARE_BANKRUPTCY', playerId: 'b' })
    expect([completeColors(s, 'a').length, ...won(s)]).toEqual([3, 'GAME_OVER', 'a', 'BANKRUPTCY'])
  })

  it('needs every street of the three colors free of mortgages', () => {
    const pawned = own(almost, 'a', [1], { mortgaged: true })
    const s = act(landOn(pawned, 9), { type: 'BUY_PROPERTY', playerId: 'a' })
    expect([s.phase, completeColors(s, 'a')]).toEqual(['END_TURN', ['LIGHT_BLUE', 'DARK_BLUE']])
    expect(won(act(s, { type: 'UNMORTGAGE', playerId: 'a', tile: 1 }))).toEqual(byColors('a'))
  })

  it('does not count stations and companies', () => {
    const s = act(landOn(own(newGame(), 'a', [...BROWN, ...BLUE, 5, 15, 25, 12, 28]), 35), { type: 'BUY_PROPERTY', playerId: 'a' })
    expect(s.phase).toBe('END_TURN')
  })

  it('goes to the player on turn when one trade completes it for both sides', () => {
    let s = own(newGame(), 'a', [...BROWN, ...BLUE, 6, 8, 19])
    s = own(s, 'b', [11, 13, 14, 26, 27, 29, 16, 18, 9])
    const swap = (from: 'a' | 'b', to: 'a' | 'b', give: number, receive: number) => {
      const proposed = act(from === 'a' ? s : skipTurn(s), {
        type: 'PROPOSE_TRADE', playerId: from, toId: to, give: { ...EMPTY, tiles: [give] }, receive: { ...EMPTY, tiles: [receive] },
      })
      return act(proposed, { type: 'RESPOND_TRADE', playerId: to, tradeId: proposed.trade!.id, accept: true })
    }
    expect(won(swap('a', 'b', 19, 9))).toEqual(byColors('a'))
    expect(won(swap('b', 'a', 9, 19))).toEqual(byColors('b'))
  })
})

describe('running out of time', () => {
  const timeout: GameAction = { type: 'END_BY_TIMEOUT', playerId: 'a' }

  it('counts cash, deeds, half of a mortgaged deed, and buildings at base price', () => {
    const s = own(own(newGame(), 'a', [5]), 'a', [LANDMARK], { level: 2 })
    expect(netWorth(s, 'a')).toBe(2000 + 200 + 550 + 280 + 420)
    expect(netWorth(own(s, 'a', [5], { mortgaged: true }), 'a')).toBe(2000 + 100 + 550 + 280 + 420)
    expect(netWorth(s, 'b')).toBe(2000)
  })

  it('makes the richest player win, whoever is on turn', () => {
    const s = act(own(setPlayer(newGame(), 'b', { cash: 1900 }), 'c', [1]), timeout)
    expect([s.phase, s.winnerId, s.endReason]).toEqual(['GAME_OVER', 'c', 'TIME_UP'])
    expect(getFinalRankings(s).map((p) => p.id)).toEqual(['c', 'a', 'd', 'b'])
  })

  it('prefers cash between equals, and never picks somebody who is bankrupt', () => {
    let s = own(setPlayer(newGame(3), 'a', { cash: 1800 }), 'a', [5])
    expect(act(s, timeout).winnerId).toBe('b')
    s = setPlayer(setPlayer(s, 'b', { cash: 0, bankrupt: true }), 'c', { cash: 10 })
    expect(getFinalRankings(s).map((p) => p.id)).toEqual(['a', 'c', 'b'])
  })

  it('ranks the winner first, even when three colors beat a richer player', () => {
    const almost = own(own(newGame(), 'a', [1, 3, 37, LANDMARK, 6, 8]), 'c', [5, 15, 25, 35, 31, 32, 34])
    const s = act(landOn(setPlayer(almost, 'a', { cash: 120 }), 9), { type: 'BUY_PROPERTY', playerId: 'a' })
    expect([s.endReason, netWorth(s, 'a') < netWorth(s, 'c')]).toEqual(['TRIPLE_MONOPOLY', true])
    expect(getFinalRankings(s).map((p) => p.id)).toEqual(['a', 'c', 'b', 'd'])
  })

  it('settles open debts on paper, so nobody is saved by the bell', () => {
    const rich = own(own(setPlayer(newGame(2), 'a', { cash: 1000 }), 'a', [31, 32, 34]), 'b', [37, LANDMARK], { level: 3 })
    const s = landOn(rich, LANDMARK)
    expect([s.phase, s.debts[0].amount]).toEqual(['DEBT_RESOLUTION', 3580])
    expect(netWorth(s, 'a')).toBe(1000 + 340 + 340 + 380 - 3580)
    expect(netWorth(s, 'b') - netWorth(rich, 'b')).toBe(3580)
    expect(act(s, timeout).winnerId).toBe('b')
    const withLoser = edit(s, (d) => void d.players.push({ ...player(d, 'b'), id: 'c', cash: 0, bankrupt: true }))
    expect(getFinalRankings(withLoser).map((p) => p.id)).toEqual(['b', 'a', 'c'])
  })

  it('stops an auction without selling, and waits for the end of a walk', () => {
    const s = act(act(landOn(newGame(), LANDMARK), { type: 'DECLINE_BUY', playerId: 'a' }), { type: 'PLACE_BID', playerId: 'b', amount: 50 })
    const over = act(s, timeout)
    expect([over.phase, over.auction, over.properties[LANDMARK].ownerId, cash(over, 'b')]).toEqual(['GAME_OVER', null, null, 2000])
    expectRefused(act(newGame(), { type: 'ROLL_DICE', playerId: 'a' }), timeout)
    expectRefused(over, timeout)
  })
})

describe('survival mode', () => {
  const survival = (count = 4) => newGame(count, SURVIVAL)

  it('plays on when somebody has three colors, with everything a full color is good for', () => {
    let s = landOn(own(survival(), 'a', [1, 3, 37, LANDMARK, 6, 8]), 9)
    s = act(s, { type: 'BUY_PROPERTY', playerId: 'a', level: 2 })
    expect([s.phase, s.winnerId, completeColors(s, 'a').length]).toEqual(['END_TURN', null, 3])
    expect([getRent(s, 6), getRent(own(survival(), 'a', [6]), 6)]).toEqual([50, 25])
    expect(act(s, { type: 'BUILD_HOUSE', playerId: 'a', tile: 9 }).properties[9].level).toBe(3)
  })

  it('has no clock that could run out', () => {
    expectRefused(survival(), { type: 'END_BY_TIMEOUT', playerId: 'a' }, 'Ván này chơi tới khi chỉ còn một người trụ lại.')
  })

  it('ends with the last player standing and ranks the others by how long they lasted', () => {
    /** Whoever is on turn owes the bank more than they have. */
    const ruin = (s: GameState) => {
      const playerId = current(s)
      const owing = edit(s, (d) => {
        d.phase = 'DEBT_RESOLUTION'
        d.debts = [{ debtorId: playerId, creditorId: null, amount: 1e6 }]
      })
      return act(owing, { type: 'DECLARE_BANKRUPTCY', playerId })
    }
    const places = (s: GameState) => getFinalRankings(s).map(({ id, eliminatedAtTurn }) => [id, eliminatedAtTurn])

    let s = ruin(skipTurn(skipTurn(survival()))) // c, on turn 3
    expect([s.phase, s.eliminatedOrder]).toEqual(['ROLL', ['c']])
    s = ruin(skipTurn(s)) // d plays on, a goes on turn 5
    expect(places(s).slice(2)).toEqual([['a', 5], ['c', 3]]) // third and fourth already for sure
    s = ruin(skipTurn(s)) // b plays on, d goes on turn 7
    expect([s.phase, s.winnerId, s.endReason]).toEqual(['GAME_OVER', 'b', 'BANKRUPTCY'])
    expect(s.eliminatedOrder).toEqual(['c', 'a', 'd'])
    expect(places(s)).toEqual([['b', null], ['d', 7], ['a', 5], ['c', 3]])
  })
})

describe('news', () => {
  const has = (s: GameState, ...news: GameEvent[]) => expect(s.news).toEqual(news)
  const about = { playerId: 'a' }

  it('starts with the game and is replaced by every action', () => {
    has(newGame(), { ...about, kind: 'START' })
    const s = act(newGame(), { type: 'ROLL_DICE', playerId: 'a' })
    has(s, { ...about, kind: 'ROLL', dice: [1, 1] })
    has(act(s, { type: 'FINISH_MOVE', playerId: 'a' }), expect.objectContaining({ kind: 'CARD' }))
  })

  it('tells what a player has run into, in order', () => {
    has(landOn(setPlayer(newGame(), 'a', { position: 38 }), 4), { ...about, kind: 'TAX', tile: 4, amount: 200 })
    const s = landOn(own(newGame(), 'b', [1]), 1) // past GO
    has(s, { ...about, kind: 'GO', amount: 300 }, { ...about, kind: 'RENT', tile: 1, toId: 'b', amount: 15 })
    has(roll(setPlayer(newGame(), 'a', { position: 27 }), 1, 2), { ...about, kind: 'JAIL' })
    has(landOn(edit(newGame(), (d) => void (d.jackpot = 70)), 20), { ...about, kind: 'JACKPOT', amount: 70 })
    has(landOn(newGame(), 20))
    has(landOn(own(newGame(), 'b', [1], { mortgaged: true }), 1), { ...about, kind: 'GO', amount: 300 })
  })

  it.each([
    ['CHANCE', 'CHANCE-12', 200],
    ['CHANCE', 'CHANCE-14', -50],
    ['CHANCE', 'CHANCE-15', -150], // three others
    ['FORTUNE', 'FORTUNE-6', 150],
    ['CHANCE', 'CHANCE-16', -130], // one house, one hotel
    ['CHANCE', 'CHANCE-9', 0],
  ] as const)('says what a card of %s does to the cash of whoever drew it (%s)', (deck, card, amount) => {
    const s = own(own(newGame(), 'a', [1], { level: 1 }), 'a', [3], { level: 3 })
    has(landOn(edit(s, (d) => void (d.decks[deck] = [card])), deck === 'CHANCE' ? 22 : 17), { ...about, kind: 'CARD', cardId: card, amount })
  })

  it('names tile, level and price of every deal', () => {
    let s = act(landOn(own(newGame(), 'a', [8, 9]), 6), { type: 'BUY_PROPERTY', playerId: 'a', level: 1 })
    has(s, { ...about, kind: 'BUY', tile: 6, level: 1, amount: 170 }, { ...about, kind: 'MONOPOLY', group: 'LIGHT_BLUE' })
    s = act(s, { type: 'BUILD_HOUSE', playerId: 'a', tile: 6 })
    has(s, { ...about, kind: 'BUILD', tile: 6, level: 2, amount: 90 })
    s = act(s, { type: 'SELL_HOUSE', playerId: 'a', tile: 6 })
    has(s, { ...about, kind: 'SELL', tile: 6, level: 1, amount: 50 })
    s = act(s, { type: 'MORTGAGE', playerId: 'a', tile: 8 })
    has(s, { ...about, kind: 'MORTGAGE', tile: 8, amount: 50 })
    has(act(s, { type: 'UNMORTGAGE', playerId: 'a', tile: 8 }), { ...about, kind: 'UNMORTGAGE', tile: 8, amount: 60 })
    has(act(landOn(own(newGame(), 'b', [13]), 13), { type: 'BUYOUT_PROPERTY', playerId: 'a' }), { ...about, kind: 'BUYOUT', tile: 13, toId: 'b', amount: 210 })
  })

  it('reports who got a tile in an auction, or that nobody did', () => {
    const auction = act(landOn(newGame(2), 13), { type: 'DECLINE_BUY', playerId: 'a' })
    const sold = act(act(auction, { type: 'PASS_BID', playerId: 'a' }), { type: 'PLACE_BID', playerId: 'b', amount: 40 })
    has(sold, { playerId: 'b', kind: 'BUY', tile: 13, level: 0, amount: 40 })
    has(act(auction, { type: 'RESOLVE_AUCTION', playerId: 'a', bidCount: 0 }), { ...about, kind: 'UNSOLD', tile: 13 })
  })

  it('covers festivals, trades, leaving jail and going bankrupt', () => {
    const festival = draw(own(newGame(), 'a', [1]), 'CHANCE', (e) => e.kind === 'FESTIVAL')
    has(act(festival, { type: 'APPLY_FESTIVAL', playerId: 'a', tile: 1 }), { ...about, kind: 'FESTIVAL', tile: 1 })

    const offer = act(newGame(), { type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b', give: { ...EMPTY, cash: 50 }, receive: EMPTY })
    has(act(offer, { type: 'RESPOND_TRADE', playerId: 'b', tradeId: '1-1', accept: true }), { ...about, kind: 'TRADE', toId: 'b' })
    has(act(offer, { type: 'RESPOND_TRADE', playerId: 'b', tradeId: '1-1', accept: false }))

    const jailed = setPlayer(newGame(), 'a', { position: 10, inJail: true })
    has(act(jailed, { type: 'PAY_JAIL_FINE', playerId: 'a' }), { ...about, kind: 'FREED' })

    const broke = landOn(own(setPlayer(newGame(3), 'a', { cash: 0 }), 'b', [37, LANDMARK]), LANDMARK)
    has(act(broke, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' }), { ...about, kind: 'BANKRUPT' })
  })
})

describe('debt and bankruptcy', () => {
  /** "a" owes "b" 3.58M of hotel rent. */
  const ruined = (s = newGame()) => landOn(own(s, 'b', [37, LANDMARK], { level: 3 }), LANDMARK)

  it('pays automatically as soon as enough cash is raised', () => {
    let s = own(setPlayer(newGame(), 'a', { cash: 30 }), 'a', [1, 3], { level: 2 })
    s = landOn(own(s, 'a', [5]), 38) // luxury tax, 150k
    expect([s.phase, s.debts]).toEqual(['DEBT_RESOLUTION', [{ debtorId: 'a', creditorId: null, amount: 150 }]])
    s = act(s, { type: 'SELL_HOUSE', playerId: 'a', tile: 1 })
    expect([s.phase, cash(s, 'a')]).toEqual(['DEBT_RESOLUTION', 60])
    s = act(s, { type: 'MORTGAGE', playerId: 'a', tile: 5 })
    expect([s.phase, cash(s, 'a'), s.debts]).toEqual(['END_TURN', 10, []])
  })

  it('gives back the extra roll of a double once the debt is paid', () => {
    let s = own(setPlayer(newGame(), 'a', { cash: 50, position: 34 }), 'a', [5])
    s = act(roll(s, 2, 2), { type: 'MORTGAGE', playerId: 'a', tile: 5 }) // luxury tax
    expect([s.phase, current(s), cash(s, 'a')]).toEqual(['ROLL', 'a', 0])
  })

  it('does not let a debtor who can pay give up, trade, build or end the turn', () => {
    const taxed = landOn(own(setPlayer(newGame(), 'a', { cash: 0 }), 'a', [LANDMARK]), 4)
    const s = edit(taxed, (d) => void (d.debts[0].amount = mortgageValue(LANDMARK))) // to the last đồng
    expect(s.phase).toBe('DEBT_RESOLUTION')
    for (const action of oneOfEach('a')) {
      if (action.type !== 'MORTGAGE' && action.type !== 'END_BY_TIMEOUT') expectRefused(s, action)
    }
    expectRefused(s, {
      type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b',
      give: { ...EMPTY, tiles: [LANDMARK] }, receive: { ...EMPTY, cash: 300 },
    })
    const paid = act(s, { type: 'MORTGAGE', playerId: 'a', tile: LANDMARK })
    expect([paid.phase, cash(paid, 'a')]).toEqual(['END_TURN', 0])
  })

  it('to a player hands them all cash, deeds and jail cards, with houses sold at half price', () => {
    const jailCards = [cardId('CHANCE', (e) => e.kind === 'JAIL_FREE')]
    let s = own(own(setPlayer(newGame(), 'a', { jailCards }), 'a', [1], { level: 3 }), 'a', [3], { level: 2 })
    s = ruined(own(s, 'a', [5], { mortgaged: true }))
    s = act(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect(player(s, 'a')).toMatchObject({ bankrupt: true, cash: 0, jailCards: [] })
    expect(player(s, 'b')).toMatchObject({ cash: 2000 + 2000 + (20 + 30 + 50) + (20 + 30), jailCards })
    expect(s.properties[1]).toMatchObject({ ownerId: 'b', level: 0, mortgaged: false })
    expect(s.properties[5]).toMatchObject({ ownerId: 'b', mortgaged: true })
    expect([s.phase, current(s), s.debts]).toEqual(['ROLL', 'b', []])
  })

  it('to the bank puts the deeds back on sale, clean', () => {
    let s = own(setPlayer(newGame(), 'a', { cash: 100 }), 'a', [1, 3], { mortgaged: true, festivalUntil: 99 })
    s = act(landOn(s, 4), { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    for (const i of [1, 3]) {
      expect(s.properties[i]).toEqual({
        ownerId: null, level: 0, mortgaged: false, festivalUntil: 0, blackoutUntil: 0,
      })
    }
    expect([current(s), s.players.slice(1).map((p) => p.cash)]).toEqual(['b', [2000, 2000, 2000]])
  })

  it('skips bankrupt players from then on and shuts them out', () => {
    let s = act(ruined(newGame(3)), { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    for (const action of oneOfEach('a')) {
      if (action.type !== 'END_BY_TIMEOUT') expectRefused(s, action) // a host who is out still runs the clock
    }
    s = skipTurn(skipTurn(s)) // b, c
    expect(current(s)).toBe('b')
  })

  it('does not leave the next player a decision about somebody else’s tile', () => {
    // Only an admin can put somebody into debt who is still thinking about a purchase.
    const thinking = landOn(setPlayer(newGame(), 'a', { cash: 0 }), 6)
    const debts = [{ debtorId: 'a', creditorId: null, amount: 150 }]
    const s = act(edit(thinking, (d) => void Object.assign(d, { phase: 'DEBT_RESOLUTION', debts })), { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect([s.phase, s.choice, current(s)]).toEqual(['ROLL', null, 'b'])
  })

  it('ends the game when one player is left', () => {
    const s = act(ruined(newGame(2)), { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect([s.phase, s.winnerId, s.endReason]).toEqual(['GAME_OVER', 'b', 'BANKRUPTCY'])
    for (const id of ['a', 'b']) for (const action of oneOfEach(id)) expectRefused(s, action)
  })

  describe('of someone who is not on turn', () => {
    const birthday = (s: GameState) => draw(s, 'FORTUNE', (e) => e.kind === 'MONEY_EACH' && e.amount > 0)

    it('waits for that player, then continues the turn', () => {
      let s = birthday(own(setPlayer(newGame(), 'c', { cash: 10 }), 'c', [5]))
      expect([s.phase, s.debts[0].debtorId, current(s)]).toEqual(['DEBT_RESOLUTION', 'c', 'a'])
      expectRefused(s, { type: 'END_TURN', playerId: 'a' })
      expectRefused(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
      s = act(s, { type: 'MORTGAGE', playerId: 'c', tile: 5 })
      expect(s.players.map((p) => p.cash)).toEqual([2150, 1950, 60, 1950])
      expect([s.phase, current(s)]).toEqual(['END_TURN', 'a'])
    })

    it('goes on with the turn if that player goes bankrupt', () => {
      let s = birthday(setPlayer(newGame(), 'b', { cash: 10 }))
      s = act(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'b' })
      expect(s.players.map((p) => p.cash)).toEqual([2110, 0, 1950, 1950])
      expect([s.phase, current(s)]).toEqual(['END_TURN', 'a'])
      expect(current(act(s, { type: 'END_TURN', playerId: 'a' }))).toBe('c')
    })
  })

  it('stops at the first creditor the player cannot pay', () => {
    let s = setPlayer(newGame(), 'a', { cash: 70 })
    s = draw(s, 'CHANCE', (e) => e.kind === 'MONEY_EACH' && e.amount < 0) // 50 to each
    expect(s.debts[0]).toEqual({ debtorId: 'a', creditorId: 'c', amount: 50 })
    s = act(s, { type: 'DECLARE_BANKRUPTCY', playerId: 'a' })
    expect(s.players.map((p) => p.cash)).toEqual([0, 2050, 2020, 2000])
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
    expect([cash(s, 'a'), cash(s, 'b')]).toEqual([1500, 2500])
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
      expect([after.trade, after.properties[37].ownerId, cash(after, 'a')]).toEqual([null, 'b', 2000])
    }
    expect(roll(s, 1, 2).trade).toBeNull()
    expect(skipTurn(s).trade).toBeNull()
  })

  it('only covers what both sides really own, without houses', () => {
    const refusals: [Partial<TradeSide>, Partial<TradeSide>, string?][] = [
      [{}, {}],
      [{ cash: 2001 }, { tiles: [37] }],
      [{ cash: 100 }, { cash: 2001 }],
      [{ tiles: [37] }, { cash: 100 }], // b's deed
      [{ tiles: [6] }, { cash: 100 }], // nobody's
      [{ cash: 100 }, { tiles: [LANDMARK] }], // a's own
      [{ jailCards: 2 }, { cash: 100 }],
      [{ cash: 100 }, { jailCards: 1 }],
      [{ cash: 100 }, { tiles: [37] }, 'a'],
      [{ cash: 100 }, { tiles: [37] }, 'stranger'],
    ]
    for (const [give, receive, toId] of refusals) expectRefused(s0, propose(s0, give, receive, toId))

    const built = own(s0, 'a', [37], { level: 1 })
    expectRefused(built, propose(built, { tiles: [37] }, { cash: 100 }), BUILT)
    expectRefused(built, propose(built, { tiles: [LANDMARK] }, { cash: 100 }), BUILT) // a house next door

    const broke = setPlayer(s0, 'c', { bankrupt: true })
    expectRefused(broke, propose(broke, { cash: 100 }, {}, 'c'))
  })

  it('is not blocked by what the other player has built in the same color', () => {
    const s = own(s0, 'b', [37], { level: 2 })
    const sold = act(s, propose(s, { tiles: [LANDMARK] }, { cash: 900 }))
    expect(act(sold, respond(sold, 'b', true)).properties[LANDMARK].ownerId).toBe('b')
    expectRefused(s, propose(s, { cash: 900 }, { tiles: [37] }), BUILT)
  })

  it('allows one open offer at a time, from the player on turn', () => {
    const s = act(s0, propose(s0, { cash: 100 }, { tiles: [37] }))
    expectRefused(s, propose(s, { cash: 200 }, { tiles: [37] }))
    expectRefused(s0, { ...propose(s0, { tiles: [37] }, { cash: 100 }, 'a'), playerId: 'b' })
  })

  it('cannot be swapped for a worse one while the other player is answering', () => {
    const generous = act(s0, propose(s0, { cash: 500 }, { tiles: [37] }))
    let s = act(generous, respond(generous, 'a', false))
    s = act(s, propose(s, { cash: 1 }, { tiles: [37] }))
    expectRefused(s, respond(generous, 'b', true))
  })

  it('can be answered with other terms, which are then for the other side to answer', () => {
    const first = act(s0, propose(s0, { cash: 100 }, { tiles: [37] }))
    const counter = (s: GameState, playerId: string, give: Partial<TradeSide>, receive: Partial<TradeSide>): GameAction => ({
      type: 'COUNTER_TRADE', playerId, tradeId: s.trade!.id, give: { ...EMPTY, ...give }, receive: { ...EMPTY, ...receive },
    })
    // Seen from b, who wants more for the deed.
    const second = act(first, counter(first, 'b', { tiles: [37] }, { cash: 700 }))
    expect(second.trade).toEqual({
      id: '1-2', fromId: 'a', toId: 'b', give: { ...EMPTY, cash: 700 }, receive: { ...EMPTY, tiles: [37] }, isCounter: true,
    })
    expectRefused(second, respond(first, 'b', true)) // the old terms are off the table
    expectRefused(second, respond(second, 'b', true)) // nobody accepts their own terms
    expectRefused(second, counter(second, 'b', { tiles: [37] }, { cash: 800 }))
    expectRefused(second, counter(second, 'c', { cash: 1 }, { cash: 2 }))
    expect(act(second, respond(second, 'b', false)).trade).toBeNull() // taken back
    const deal = act(second, respond(second, 'a', true))
    expect([deal.properties[37].ownerId, cash(deal, 'a'), cash(deal, 'b')]).toEqual(['a', 1300, 2700])

    const third = act(second, counter(second, 'a', { cash: 500 }, { tiles: [37] }))
    expect(third.trade).toMatchObject({ give: { cash: 500 }, receive: { tiles: [37] } })
    expect(third.trade!.isCounter).toBeUndefined()
    expect(cash(act(third, respond(third, 'b', true)), 'b')).toBe(2500)
    // Checked like any other offer.
    expectRefused(first, counter(first, 'b', { tiles: [LANDMARK] }, { cash: 700 }))
    expectRefused(first, counter(first, 'b', { tiles: [37] }, { cash: 2001 }))
    expectRefused(first, { ...counter(first, 'b', {}, {}), give: null } as unknown as GameAction)
  })

  it('comes to an end after so many offers in one turn', () => {
    let s = s0
    for (let i = 0; i < OFFERS_PER_TURN; i++) {
      s = act(s, propose(s, { cash: 100 }, { tiles: [37] }))
      if (i < OFFERS_PER_TURN - 1) s = act(s, respond(s, 'b', false))
    }
    expectRefused(s, { type: 'COUNTER_TRADE', playerId: 'b', tradeId: s.trade!.id, give: { ...EMPTY, tiles: [37] }, receive: { ...EMPTY, cash: 300 } })
    s = act(s, respond(s, 'b', false))
    expectRefused(s, propose(s, { cash: 100 }, { tiles: [37] }))
    const next = skipTurn(s)
    expect(act(next, propose(next, { cash: 100 }, { tiles: [5] }, 'a')).trade).not.toBeNull()
  })

  // In jail, with a full set, houses elsewhere and a pawned station: every kind of move is possible.
  let busy = setPlayer(newGame(), 'a', { position: 10, inJail: true, jailCards })
  busy = own(own(busy, 'a', [37, LANDMARK]), 'a', [1, 3], { level: 1 })
  busy = own(busy, 'a', [15], { mortgaged: true })
  const offered = act(busy, propose(busy, { cash: 1950, tiles: [LANDMARK], jailCards: 1 }, { cash: 500 }))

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
    ['the set of the proposed deed has a house', own(open, 'a', [37], { level: 1 }), BUILT],
    ['the set of the requested deed has a house', own(open, 'b', [3], { level: 1 }), BUILT],
    ['the jail card is gone', setPlayer(open, 'a', { jailCards: [] }), 'A không đủ Giấy Thoát Tù.'],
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
      expect(getRent(s, LANDMARK), `turn ${turn}`).toBe(300)
    }
    expect(getRent(skipTurn(s), LANDMARK)).toBe(150)
  })

  it('charges the doubled rent, on top of the full set bonus', () => {
    let s = festival(own(newGame(), 'a', [37, LANDMARK]))
    s = act(s, { type: 'APPLY_FESTIVAL', playerId: 'a', tile: LANDMARK })
    s = landOn(skipTurn(s), LANDMARK)
    expect([cash(s, 'a'), cash(s, 'b')]).toEqual([2600, 1400])
  })

  it('blackout blocks the rent for one round, including the next turn of whoever drew it', () => {
    let s = blackout(own(newGame(2), 'b', [LANDMARK]))
    expect([s.phase, s.choice]).toEqual(['ACTION', 'BLACKOUT'])
    s = act(s, { type: 'APPLY_BLACKOUT', playerId: 'a', tile: LANDMARK })
    s = landOn(skipTurn(skipTurn(s)), LANDMARK)
    expect(cash(s, 'a')).toBe(2000)
    s = landOn(skipTurn(skipTurn(s)), LANDMARK)
    expect(cash(s, 'a')).toBe(1850)
  })

  it('count rounds by the players still in the game', () => {
    const duel = setPlayer(newGame(3), 'c', { bankrupt: true, cash: 0 })
    const rentPerTurn = (s: GameState, turns: number) =>
      Array.from({ length: turns }, () => getRent((s = skipTurn(s)), LANDMARK))

    const party = act(festival(own(duel, 'a', [LANDMARK])), { type: 'APPLY_FESTIVAL', playerId: 'a', tile: LANDMARK })
    expect(rentPerTurn(party, 7)).toEqual([300, 300, 300, 300, 300, 300, 150])
    const dark = act(blackout(own(duel, 'b', [LANDMARK])), { type: 'APPLY_BLACKOUT', playerId: 'a', tile: LANDMARK })
    expect(rentPerTurn(dark, 3)).toEqual([0, 0, 150])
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
    const s = draw(newGame(), 'FORTUNE', (e) => e.kind === 'MONEY' && e.amount === 300)
    expect(s.lastCard).toEqual({ playerId: 'a', cardId: 'FORTUNE-1' })
    expect(cash(s, 'a')).toBe(2300)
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
    expect(player(s, 'a')).toMatchObject({ position: 10, inJail: true, cash: 2000 })
    expect(s.phase).toBe('END_TURN')
  })

  it('charges repairs per house or villa and per hotel', () => {
    let s = own(own(newGame(), 'a', [1, 6]), 'a', [3], { level: 3 })
    s = own(own(s, 'a', [8], { level: 1 }), 'a', [11], { level: 2 })
    s = draw(own(s, 'b', [13], { level: 2 }), 'CHANCE', (e) => e.kind === 'REPAIR')
    expect(cash(s, 'a')).toBe(2000 - 100 - 30 - 30)
    expect(s.news).toEqual([expect.objectContaining({ kind: 'CARD', amount: -160 })])
  })

  it('leaves no trace that gets lost on the way to other screens', () => {
    const s = draw(newGame(), 'CHANCE', (e) => e.kind === 'REPAIR')
    expect(JSON.parse(JSON.stringify(s))).toEqual(s)
  })

  it('moves the player in a second walk, collecting on the way past GO', () => {
    let s = draw(newGame(), 'CHANCE', (e) => e.kind === 'MOVE_TO' && e.tile === 19)
    expect([s.phase, s.pendingSteps, player(s, 'a').position]).toEqual(['MOVING', 37, 22])
    s = act(s, { type: 'FINISH_MOVE', playerId: 'a' })
    expect([s.phase, player(s, 'a').position, cash(s, 'a')]).toEqual(['ACTION', 19, 2300])
  })

  it('finds the nearest station and utility, also past GO', () => {
    const nearest = (kind: string, tile: number) => {
      const s = draw(newGame(), 'CHANCE', (e) => e.kind === 'MOVE_NEAREST' && e.tileKind === kind, tile)
      const { position, cash } = player(act(s, { type: 'FINISH_MOVE', playerId: 'a' }), 'a')
      return [position, cash]
    }
    expect(nearest('STATION', 22)).toEqual([25, 2000])
    expect(nearest('STATION', 36)).toEqual([5, 2300])
    expect(nearest('UTILITY', 36)).toEqual([12, 2300])
  })

  it('walks back 3 tiles, onto a tax or another card', () => {
    const back = (tile: number) => {
      const s = draw(newGame(), 'CHANCE', (e) => e.kind === 'MOVE_BY', tile)
      expect(s.pendingSteps).toBe(-3)
      return act(s, { type: 'FINISH_MOVE', playerId: 'a' })
    }
    expect(player(back(7), 'a')).toMatchObject({ position: 4, cash: 1800 })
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
    const lobby = createLobby('a', seats(4), { ...NO_RULES, speedMode: true })
    const s = act(lobby, { type: 'START_GAME', playerId: 'a' }, seededRng(3))
    const dealt = OWNABLE_TILES.filter((i) => s.properties[i].ownerId)
    expect(dealt).toHaveLength(8)
    expect(dealt.every((i) => deedAt(i).kind === 'STREET')).toBe(true)
    for (const p of s.players) {
      expect(dealt.filter((i) => s.properties[i].ownerId === p.id)).toHaveLength(2)
      expect(p.cash).toBe(2000)
    }
    expect(OWNABLE_TILES.some((i) => newGame().properties[i].ownerId)).toBe(false)
  })

  it('freeParkingJackpot collects taxes, card fines and jail fines for whoever parks there', () => {
    let s = landOn(newGame(4, { freeParkingJackpot: true }), 4) // a: 200 tax
    s = draw(skipTurn(s), 'CHANCE', (e) => e.kind === 'MONEY' && e.amount === -50) // b
    s = setPlayer(skipTurn(s), 'c', { position: 10, inJail: true })
    s = act(s, { type: 'PAY_JAIL_FINE', playerId: 'c' })
    expect(s.jackpot).toBe(350)
    s = landOn(skipTurn(s), 20) // d
    expect([cash(s, 'd'), s.jackpot]).toEqual([2350, 0])
  })

  it('freeParkingJackpot ignores purchases, and does nothing when off', () => {
    const bought = act(landOn(newGame(4, { freeParkingJackpot: true }), 5), { type: 'BUY_PROPERTY', playerId: 'a' })
    expect(bought.jackpot).toBe(0)
    const s = landOn(skipTurn(landOn(newGame(), 4)), 20)
    expect([cash(s, 'b'), s.jackpot]).toEqual([2000, 0])
  })

  it('doubleGoBonus pays 600k for landing exactly on GO, 300k for passing', () => {
    expect(cash(landOn(newGame(4, { doubleGoBonus: true }), 0), 'a')).toBe(2600)
    expect(cash(landOn(newGame(4, { doubleGoBonus: true }), 1), 'a')).toBe(2300)
    expect(cash(landOn(newGame(), 0), 'a')).toBe(2300)

    const byCard = draw(newGame(4, { doubleGoBonus: true }), 'CHANCE', (e) => e.kind === 'MOVE_TO' && e.tile === 0)
    expect(cash(act(byCard, { type: 'FINISH_MOVE', playerId: 'a' }), 'a')).toBe(2600)
  })
})

describe('random play', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('never gets stuck or breaks the rules (seed %i)', (seed) => {
    const rng = seededRng(seed)
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]
    const rules = { speedMode: seed % 2 === 0, freeParkingJackpot: seed % 3 === 0, doubleGoBonus: seed % 4 === 0 }
    let s = act(createLobby('a', seats(2 + (seed % 3)), { ...NO_RULES, ...rules, ...(seed > 5 && SURVIVAL) }), {
      type: 'START_GAME', playerId: 'a',
    }, rng)

    const side = (): TradeSide => ({
      cash: Math.floor(rng() * 4) * 100,
      tiles: rng() < 0.7 ? [pick(OWNABLE_TILES)] : [],
      jailCards: rng() < 0.1 ? 1 : 0,
    })
    /** Every way to play this action type right now, over all players and tiles. */
    const variants = (template: GameAction): GameAction[] =>
      s.players.flatMap(({ id: playerId }): GameAction[] => {
        switch (template.type) {
          case 'BUY_PROPERTY':
            return ([0, 1, 2] as const).map((level) => ({ ...template, playerId, level }))
          case 'PLACE_BID':
            return [{ ...template, playerId, amount: s.auction ? s.auction.highestBid + pick([20, 50, 200]) : 0 }]
          case 'RESOLVE_AUCTION':
            return [{ ...template, playerId, bidCount: s.auction?.bidCount ?? 0 }]
          case 'PROPOSE_TRADE':
            return Array.from({ length: 20 }, () => ({
              ...template, playerId, toId: pick(s.players).id, give: side(), receive: side(),
            }))
          case 'RESPOND_TRADE':
            return [{ ...template, playerId, tradeId: s.trade?.id ?? '', accept: rng() < 0.7 }]
          case 'COUNTER_TRADE':
            return s.trade ? [{ ...template, playerId, tradeId: s.trade.id, give: side(), receive: side() }] : []
          default:
            return 'tile' in template
              ? OWNABLE_TILES.map((tile) => ({ ...template, playerId, tile }))
              : [{ ...template, playerId }]
        }
      })

    const played = new Set<string>()
    for (let step = 0; step < 2500 && s.phase !== 'GAME_OVER'; step++) {
      const types = oneOfEach('a').filter(({ type }) => type !== 'END_BY_TIMEOUT').sort(() => rng() - 0.5)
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
