import { describe, expect, it } from 'vitest'
import { decideBotAction, deedWorth } from '../botAI'
import { applyAction, createLobby } from '../reducer'
import type { BotPersonality, GameState, HouseRules, TradeSide } from '../types'
import {
  act,
  brokenInvariants,
  draw,
  edit,
  landOn,
  newGame,
  NO_RULES,
  own,
  player,
  seats,
  seededRng,
  setPlayer,
  skipTurn,
  SURVIVAL,
} from './helpers'

const ALL: BotPersonality[] = ['AGGRESSIVE', 'TRADER', 'CAUTIOUS']

/** Everyone else is human, so only "a" ever answers. */
const botGame = (personality: BotPersonality, count = 4) => newGame(count, {}, [personality])

const inSurvival = (s: GameState) => edit(s, (d) => void Object.assign(d.rules, SURVIVAL))

/** Player "a" at the end of a turn in which they rolled `dice`. */
const endOfTurn = (s: GameState, dice: [number, number] = [6, 5]) =>
  edit(s, (d) => void Object.assign(d, { phase: 'END_TURN', canRoll: false, dice }))

const decide = (s: GameState, id = 'a') => decideBotAction(s, id)

describe('deedWorth', () => {
  it('values a deed by what it does to its set', () => {
    const s = newGame()
    const plain = deedWorth(own(s, 'b', [18]), 'a', 16)
    const started = deedWorth(own(s, 'a', [18]), 'a', 16)
    const blocking = deedWorth(own(s, 'b', [18, 19]), 'a', 16)
    const completing = deedWorth(own(s, 'a', [18, 19]), 'a', 16)
    expect(plain).toBeLessThan(started)
    expect(started).toBeLessThan(blocking)
    expect(blocking).toBeLessThan(completing)
  })

  it('values stations more with every station owned', () => {
    expect(deedWorth(own(newGame(), 'a', [5, 15, 25]), 'a', 35)).toBeGreaterThan(deedWorth(newGame(), 'a', 35))
  })
})

describe('buying and bidding', () => {
  /** The level at which each personality buys Phú Quốc (250k, 420k or 690k), or null if it does not. */
  const levels = (cash: number) =>
    ALL.map((personality) => {
      const action = decide(landOn(setPlayer(botGame(personality), 'a', { cash }), 24))!
      return action.type === 'BUY_PROPERTY' ? action.level : null
    })

  it('spends down to a reserve that depends on the personality', () => {
    expect(levels(250 + 250)).toEqual([0, 0, 0])
    expect(levels(250 + 200)).toEqual([0, 0, null])
    expect(levels(250 + 100)).toEqual([0, null, null])
    expect(levels(250 + 99)).toEqual([null, null, null])
  })

  it('weighs the surcharge for building early against the cash it has left', () => {
    expect(levels(2300)).toEqual([2, 2, 2])
    expect(levels(2000)).toEqual([2, 2, 1])
    expect(levels(1200)).toEqual([2, 1, 0])
    expect(levels(1000)).toEqual([2, 0, 0])
    expect(levels(700)).toEqual([1, 0, 0])
  })

  it('never pays the surcharge for the street that completes a color, but builds there right after', () => {
    let s = landOn(own(botGame('AGGRESSIVE'), 'a', [21, 23]), 24)
    const purchase = decide(s)!
    expect(purchase).toMatchObject({ type: 'BUY_PROPERTY', level: 0 })
    s = act(s, purchase)
    expect(decide(s)).toMatchObject({ type: 'BUILD_HOUSE' })
  })

  it('buys stations and companies without asking for a building', () => {
    for (const tile of [5, 12]) {
      expect(decide(landOn(botGame('AGGRESSIVE'), tile))).toMatchObject({ type: 'BUY_PROPERTY', level: 0 })
    }
  })

  it('digs into the reserve to finish a set', () => {
    const s = setPlayer(botGame('CAUTIOUS'), 'a', { cash: 250 + 150 })
    expect(decide(landOn(s, 24))!.type).toBe('DECLINE_BUY')
    expect(decide(landOn(own(s, 'a', [21, 23]), 24))!.type).toBe('BUY_PROPERTY')
  })

  /** The highest price "a" goes along with when "b" keeps raising. */
  const ceiling = (s: GameState, tile = 24) => {
    let auction = act(landOn(edit(s, (d) => void (d.currentPlayerIndex = 1)), tile), {
      type: 'DECLINE_BUY', playerId: 'b',
    })
    let best = 0
    for (;;) {
      const action = decide(auction)!
      if (action.type !== 'PLACE_BID') return best
      best = action.amount
      auction = act(act(auction, action), { type: 'PLACE_BID', playerId: 'b', amount: best + 20 })
    }
  }

  it('bids more the more it wants the deed, and the bolder it is', () => {
    const game = botGame('TRADER')
    const plain = ceiling(game)
    const blocking = ceiling(own(game, 'c', [21, 23]))
    const completing = ceiling(own(game, 'a', [21, 23]))
    expect(plain).toBeGreaterThanOrEqual(250)
    expect(blocking).toBeGreaterThan(plain)
    expect(completing).toBeGreaterThan(blocking)

    const [bold, , careful] = ALL.map((p) => ceiling(botGame(p)))
    expect(bold).toBeGreaterThan(careful)
  })

  it('never bids into its reserve, and waits while it leads', () => {
    expect(ceiling(setPlayer(botGame('CAUTIOUS'), 'a', { cash: 290 }))).toBe(40)
    expect(ceiling(setPlayer(botGame('CAUTIOUS'), 'a', { cash: 250 }))).toBe(0)

    const open = act(landOn(botGame('AGGRESSIVE'), 24), { type: 'DECLINE_BUY', playerId: 'a' })
    expect(decide(open)).toMatchObject({ amount: 130 }) // half of 250k
    const leading = act(open, decide(open)!)
    expect(leading.auction!.highestBidderId).toBe('a')
    expect(decide(leading)).toBeNull()
  })
})

describe('managing deeds', () => {
  /** Lets "a" do whatever it wants before ending the turn. */
  const manage = (s: GameState) => {
    for (let action = decide(s)!; action.type !== 'END_TURN'; action = decide(s)!) s = act(s, action)
    return s
  }

  it.each(ALL)('%s turns a monopoly into hotels when it can afford to', (personality) => {
    const s = manage(endOfTurn(own(setPlayer(botGame(personality), 'a', { cash: 3000 }), 'a', [16, 18, 19])))
    expect([16, 18, 19].map((i) => s.properties[i].level)).toEqual([3, 3, 3])
  })

  it('stops building at its reserve', () => {
    // Đà Lạt twice for 110k and 160k. Another 110k would leave less than 200k.
    const s = manage(endOfTurn(own(setPlayer(botGame('TRADER'), 'a', { cash: 570 }), 'a', [16, 18, 19])))
    expect([player(s, 'a').cash, s.properties[19].level]).toEqual([300, 2])
  })

  it('upgrades the street it lands on, down to its reserve', () => {
    const landed = (cash: number) => landOn(own(setPlayer(botGame('TRADER'), 'a', { cash }), 'a', [19]), 19)
    expect(decide(landed(310))).toMatchObject({ type: 'BUILD_HOUSE', tile: 19 })
    expect(decide(landed(309))).toMatchObject({ type: 'SKIP_UPGRADE' })
  })

  it('buys back pawned deeds, those of a set first', () => {
    const s = own(setPlayer(botGame('TRADER'), 'a', { cash: 1000 }), 'a', [5, 16, 18, 19], { mortgaged: true })
    expect(decide(endOfTurn(s))).toMatchObject({ type: 'UNMORTGAGE', tile: 19 })
    expect(decide(endOfTurn(setPlayer(s, 'a', { cash: 299 })))!.type).toBe('END_TURN')
  })

  it('puts a festival on its best deed and a blackout on the scariest one', () => {
    const s = own(own(botGame('TRADER'), 'a', [1, 39]), 'b', [3, 34, 5])
    expect(decide(draw(s, 'CHANCE', (e) => e.kind === 'FESTIVAL'))).toMatchObject({ type: 'APPLY_FESTIVAL', tile: 39 })
    expect(decide(draw(s, 'CHANCE', (e) => e.kind === 'BLACKOUT'))).toMatchObject({ type: 'APPLY_BLACKOUT', tile: 34 })
  })
})

describe('taking streets over', () => {
  const cautious = botGame('CAUTIOUS')

  it.each(ALL)('%s does so to complete a color, not just to own one more street', (personality) => {
    const theirs = own(botGame(personality), 'b', [24])
    expect(decide(landOn(theirs, 24))!.type).toBe('DECLINE_BUYOUT')
    expect(decide(landOn(own(theirs, 'a', [21, 23]), 24))!.type).toBe('BUYOUT_PROPERTY')
    const withVilla = own(theirs, 'b', [24], { level: 2 })
    expect(decide(landOn(own(withVilla, 'a', [21, 23]), 24))!.type).toBe('BUYOUT_PROPERTY')
  })

  it('keeps its reserve while doing so', () => {
    const landed = (cash: number) =>
      landOn(own(own(setPlayer(cautious, 'a', { cash }), 'b', [24]), 'a', [21, 23]), 24) // 70k rent, 380k price
    expect(decide(landed(70 + 380 + 250))!.type).toBe('BUYOUT_PROPERTY')
    expect(decide(landed(70 + 380 + 249))!.type).toBe('DECLINE_BUYOUT')
  })

  it('overpays to break into the colors of who is one short of winning', () => {
    /** On Ninh Bình, where 380k buys land and a villa worth 250k. */
    const landed = (tiles: number[], cash = 2000) =>
      landOn(own(own(setPlayer(cautious, 'a', { cash }), 'b', tiles), 'b', [6], { level: 2 }), 6)
    expect(decide(landed([8, 9]))!.type).toBe('DECLINE_BUYOUT')
    expect(decide(landed([8, 9, 1, 3]))!.type).toBe('BUYOUT_PROPERTY') // two complete colors, this is one
    expect(decide(landed([8, 37, 39, 1, 3]))!.type).toBe('BUYOUT_PROPERTY') // one street from the third
    expect(decide(landed([37, 39, 1, 3]))!.type).toBe('DECLINE_BUYOUT') // still far from it
    expect(decide(landed([8, 37, 39, 1, 3], 180 + 380 + 84))!.type).toBe('BUYOUT_PROPERTY')
    expect(decide(landed([8, 37, 39, 1, 3], 180 + 380 + 83))!.type).toBe('DECLINE_BUYOUT')
    expect(decide(inSurvival(landed([8, 9, 1, 3])))!.type).toBe('DECLINE_BUYOUT') // three colors win nothing there
  })
})

describe('the deed that decides the game', () => {
  const EMPTY: TradeSide = { cash: 0, tiles: [], jailCards: 0 }
  const TWO_COLORS_AND = [1, 3, 37, 39]
  const almost = (id: string) => own(botGame('CAUTIOUS'), id, [...TWO_COLORS_AND, 6, 8])
  const poor = (s: GameState, cash: number) => setPlayer(s, 'a', { cash })

  it('is worth every đồng to who wins with it, be it from the bank, its owner or a pawnbroker', () => {
    const wins = (s: GameState) => expect(act(s, decide(s)!)).toMatchObject({ winnerId: 'a', endReason: 'TRIPLE_MONOPOLY' })
    wins(landOn(poor(almost('a'), 120), 9))
    wins(landOn(poor(own(almost('a'), 'b', [9]), 30 + 180), 9))
    wins(endOfTurn(poor(own(own(almost('a'), 'a', [9]), 'a', [1], { mortgaged: true }), 40)))
  })

  it('is kept from a rival who would win with it', () => {
    expect(decide(landOn(poor(almost('b'), 120), 9))!.type).toBe('BUY_PROPERTY')
    expect(decide(landOn(poor(almost('b'), 119), 9))!.type).toBe('DECLINE_BUY')
  })

  it('is nothing special in survival mode', () => {
    expect(decide(inSurvival(landOn(poor(almost('b'), 120), 9)))!.type).toBe('DECLINE_BUY')
  })

  it('takes a bot to its last bid, unless somebody harmless is about to get it', () => {
    const led = (by: string, cash: number) => {
      const auction = act(landOn(poor(almost('b'), cash), 9), { type: 'DECLINE_BUY', playerId: 'a' })
      return decide(act(auction, { type: 'PLACE_BID', playerId: by, amount: 900 }))
    }
    expect(led('b', 920)).toMatchObject({ type: 'PLACE_BID', amount: 920 })
    expect(led('b', 919)).toMatchObject({ type: 'PASS_BID' })
    expect(led('c', 2000)).toMatchObject({ type: 'PASS_BID' })
    const own9 = act(landOn(poor(almost('a'), 920), 9), { type: 'DECLINE_BUY', playerId: 'a' })
    expect(decide(act(own9, { type: 'PLACE_BID', playerId: 'c', amount: 900 }))).toMatchObject({ amount: 920 })
  })

  it('is never sold to a rival, and bought at any price', () => {
    const offer = (s: GameState, give: TradeSide, receive: TradeSide) =>
      decide(act(skipTurn(s), { type: 'PROPOSE_TRADE', playerId: 'b', toId: 'a', give, receive }))
    const [nine, fortune] = [{ ...EMPTY, tiles: [9] }, { ...EMPTY, cash: 1900 }]
    expect(offer(own(almost('b'), 'a', [9]), fortune, nine)).toMatchObject({ accept: false })
    expect(offer(own(almost('a'), 'b', [9]), nine, fortune)).toMatchObject({ accept: true })
  })
})

describe('jail', () => {
  const jailed = (patch = {}) => setPlayer(botGame('TRADER'), 'a', { position: 10, inJail: true, ...patch })

  it('hurries out while there is land to buy, sits it out later', () => {
    expect(decide(jailed({ jailCards: ['CHANCE-9'] }))!.type).toBe('USE_JAIL_CARD')
    expect(decide(jailed())!.type).toBe('PAY_JAIL_FINE')
    expect(decide(jailed({ cash: 299 }))!.type).toBe('ROLL_DICE')
    const lateGame = own(jailed(), 'b', Object.keys(jailed().properties).map(Number))
    expect(decide(lateGame)!.type).toBe('ROLL_DICE')
  })
})

describe('debts', () => {
  it('pawns the least valuable deeds first and sells houses only when it must', () => {
    let s = own(own(setPlayer(botGame('TRADER'), 'a', { cash: 0 }), 'a', [16, 18, 19], { level: 1 }), 'a', [1, 3, 5])
    s = edit(landOn(s, 4), (d) => void (d.debts[0].amount = 600))
    const steps: unknown[] = []
    while (s.phase === 'DEBT_RESOLUTION') {
      const action = decide(s)!
      steps.push([action.type, 'tile' in action && action.tile])
      s = act(s, action)
    }
    expect(steps).toEqual([
      ['MORTGAGE', 1], ['MORTGAGE', 3], ['MORTGAGE', 5],
      ['SELL_HOUSE', 16], ['MORTGAGE', 16],
      ['SELL_HOUSE', 18], ['MORTGAGE', 18],
      ['SELL_HOUSE', 19], ['MORTGAGE', 19],
    ])
    expect(player(s, 'a').cash).toBe(170 + 180 + 280 - 600) // deeds, houses, streets, debt
  })

  it('gives up at once when nothing can cover the debt', () => {
    const s = landOn(own(setPlayer(botGame('CAUTIOUS'), 'a', { cash: 0 }), 'a', [1]), 4)
    expect(decide(s)!.type).toBe('DECLARE_BANKRUPTCY')
  })
})

describe('trading', () => {
  const EMPTY: TradeSide = { cash: 0, tiles: [], jailCards: 0 }
  const oneShort = own(own(botGame('TRADER'), 'a', [16, 18]), 'b', [19])

  it('offers cash for the last deed of a set, once per turn', () => {
    const s = endOfTurn(oneShort)
    const offer = decide(s)!
    expect(offer).toMatchObject({ type: 'PROPOSE_TRADE', toId: 'b', receive: { tiles: [19] } })
    const refused = act(act(s, offer), { type: 'RESPOND_TRADE', playerId: 'b', tradeId: '1-1', accept: false })
    expect(decide(refused)!.type).toBe('END_TURN')
  })

  it('keeps quiet when the owner would refuse anyway', () => {
    const s = own(own(newGame(4, {}, ['TRADER', 'CAUTIOUS']), 'a', [16, 18]), 'b', [19])
    expect(decide(endOfTurn(s))!.type).toBe('END_TURN')
  })

  it('does not bring it up every turn', () => {
    expect(decide(endOfTurn(oneShort, [1, 2]))!.type).toBe('END_TURN')
  })

  it('offers the deed the other player is missing when cash is short', () => {
    const s = own(own(setPlayer(oneShort, 'a', { cash: 300 }), 'a', [11]), 'b', [13, 14])
    expect(decide(endOfTurn(s))).toMatchObject({ give: { cash: 0, tiles: [11] }, receive: { tiles: [19] } })
  })

  it('can end a turn in which nobody has rolled yet', () => {
    const s = edit(botGame('TRADER'), (d) => void Object.assign(d, { phase: 'END_TURN', canRoll: false }))
    expect([s.dice, decide(s)]).toEqual([null, { type: 'END_TURN', playerId: 'a' }])
  })

  it('withdraws an offer nobody answered, so the turn can end', () => {
    const s = endOfTurn(oneShort)
    const waiting = act(s, decide(s)!)
    const after = act(waiting, decide(waiting)!)
    expect(after.trade).toBeNull()
    expect(decide(after)!.type).toBe('END_TURN')
  })

  it.each(ALL)('%s takes a good offer and refuses to be ripped off', (personality) => {
    const s = own(newGame(2, {}, ['TRADER', personality]), 'b', [19])
    const answer = (cash: number) => {
      const proposed = act(own(s, 'a', [16, 18]), {
        type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b', give: { ...EMPTY, cash }, receive: { ...EMPTY, tiles: [19] },
      })
      return decide(proposed, 'b')
    }
    expect(answer(200)).toMatchObject({ type: 'RESPOND_TRADE', accept: false }) // face value arms a rival
    expect(answer(400)).toMatchObject({ type: 'RESPOND_TRADE', accept: true })
  })

  it('declines an offer that can no longer go through', () => {
    const s = act(own(newGame(2, {}, ['TRADER', 'AGGRESSIVE']), 'b', [19]), {
      type: 'PROPOSE_TRADE', playerId: 'a', toId: 'b', give: { ...EMPTY, cash: 1500 }, receive: { ...EMPTY, tiles: [19] },
    })
    expect(decide(setPlayer(s, 'a', { cash: 100 }), 'b')).toMatchObject({ accept: false })
  })
})

describe('whose decision it is', () => {
  it('stays silent for humans, other turns, the lobby and a finished game', () => {
    const s = newGame(3, {}, ['TRADER', 'TRADER'])
    expect(decide(s, 'c')).toBeNull()
    expect(decide(s, 'b')).toBeNull()
    expect(decide(s, 'nobody')).toBeNull()
    expect(decide(createLobby('a', seats(2, ['TRADER']), NO_RULES))).toBeNull()
    expect(decide({ ...s, phase: 'GAME_OVER', winnerId: 'a' })).toBeNull()
  })

  it('answers for a bot that owes money on someone else\'s turn', () => {
    const s = own(setPlayer(newGame(2, {}, ['TRADER', 'TRADER']), 'b', { cash: 0 }), 'b', [5])
    const birthday = draw(s, 'FORTUNE', (e) => e.kind === 'MONEY_EACH' && e.amount > 0)
    expect(decide(birthday, 'a')).toBeNull()
    expect(decide(birthday, 'b')).toMatchObject({ type: 'MORTGAGE', tile: 5 })
  })
})

describe('bot-only games', () => {
  it.each(Array.from({ length: 50 }, (_, i) => i + 1))('are played to the end with legal moves only (seed %i)', (seed) => {
    const rng = seededRng(seed)
    const isSurvival = seed > 35
    const bots = Array.from({ length: 2 + (seed % 3) }, (_, i) => ALL[(i + seed) % 3])
    const rules: HouseRules = {
      speedMode: seed % 2 === 0,
      freeParkingJackpot: seed % 3 === 0,
      doubleGoBonus: seed % 4 === 0,
      startingCash: ([2000, 3000, 5000] as const)[seed % 5 % 3],
      matchDurationSec: isSurvival ? null : 900,
      survivalMode: isSurvival,
    }
    let s = applyAction(createLobby('a', seats(bots.length, bots), rules), { type: 'START_GAME', playerId: 'a' }, rng)

    for (let step = 0; s.phase !== 'GAME_OVER' && step < 20000; step++) {
      // Whoever received an offer answers before its sender gets to withdraw it.
      const ids = s.trade ? [s.trade.toId] : s.players.map((p) => p.id)
      const action = ids.map((id) => decide(s, id)).find((a) => a !== null)
      if (!action) throw new Error(`no bot acts in ${s.phase} at step ${step}`)
      const next = applyAction(s, action, rng)
      if (next === s) throw new Error(`illegal ${JSON.stringify(action)} in ${s.phase} at step ${step}`)
      s = next
      const broken = brokenInvariants(s)
      if (broken.length > 0) throw new Error(`${broken.join(', ')} after ${JSON.stringify(action)}`)
    }
    expect([s.phase, s.winnerId]).toEqual(['GAME_OVER', expect.any(String)])
    if (isSurvival) expect([s.endReason, s.eliminatedOrder.length]).toEqual(['BANKRUPTCY', bots.length - 1])
    expect(s.turn).toBeLessThan(400)
  })
})
