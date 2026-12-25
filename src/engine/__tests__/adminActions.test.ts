import { describe, expect, it } from 'vitest'
import { applyAdminAction, getAdminError } from '../adminActions'
import { OWNABLE_TILES } from '../boardData'
import { decideBotAction } from '../botAI'
import { CARDS } from '../cardsData'
import { applyAction, completeColors, createLobby, getFinalRankings } from '../reducer'
import type { AdminAction, ColorGroup, GameAction, GameState, Level, Rng } from '../types'
import {
  act, brokenInvariants, cardId, current, edit, expectRefused, freeze, landOn, newGame, NO_RULES, own, player, seats, seededRng, setPlayer, SURVIVAL,
} from './helpers'

/** Applies an edit that must be possible, and checks that the game can go on from there. */
function admin(s: GameState, action: AdminAction, rng: Rng = () => 0): GameState {
  expect(getAdminError(s, action)).toBeNull()
  const next = applyAdminAction(freeze(s), action, rng)
  expect(brokenInvariants(next)).toEqual([])
  return next
}

function expectImpossible(s: GameState, action: AdminAction, reason: unknown = expect.any(String)): void {
  expect(getAdminError(s, action)).toEqual(reason)
  expect(applyAdminAction(freeze(s), action, () => 0)).toBe(s)
}

const kinds = (s: GameState) => s.news.map(({ kind }) => kind)
/** Would roll a 1 and a 1. */
const low: Rng = () => 0

const HA_LONG = 8
const HOAN_KIEM = 37

describe('rigged dice', () => {
  it('show exactly what they were rigged to, once', () => {
    const rigged = admin(newGame(), { type: 'ADMIN_RIG_DICE', dice: [6, 4] })
    const rolled = act(rigged, { type: 'ROLL_DICE', playerId: 'a' }, low)
    expect(rolled).toMatchObject({ dice: [6, 4], pendingSteps: 10, riggedDice: null })
    expect(rolled.news).toEqual([{ playerId: 'a', kind: 'ROLL', dice: [6, 4] }])
    const later = act(edit(rolled, (d) => void Object.assign(d, { phase: 'ROLL', pendingSteps: null })), { type: 'ROLL_DICE', playerId: 'a' }, low)
    expect(later.dice).toEqual([1, 1])
  })

  it('stay that way while they are locked, and until somebody lets go of them', () => {
    let s = admin(newGame(), { type: 'ADMIN_RIG_DICE', dice: [2, 3], lock: true })
    for (let i = 0; i < 5; i++) {
      s = act(s, { type: 'ROLL_DICE', playerId: current(s) }, low)
      expect(s.dice).toEqual([2, 3])
      s = admin(s, { type: 'ADMIN_FORCE_NEXT_TURN' })
    }
    s = admin(s, { type: 'ADMIN_RIG_DICE', dice: null })
    expect(act(s, { type: 'ROLL_DICE', playerId: current(s) }, low).dice).toEqual([1, 1])
  })

  it('send somebody to jail with three doubles, and are used up by that', () => {
    let s = admin(newGame(), { type: 'ADMIN_RIG_DICE', dice: [5, 5], rolls: 3 })
    for (const doublesCount of [1, 2]) {
      s = act(s, { type: 'ROLL_DICE', playerId: 'a' }, low)
      expect(s).toMatchObject({ doublesCount, riggedDice: [5, 5] })
      s = edit(s, (d) => void Object.assign(d, { phase: 'ROLL', pendingSteps: null }))
    }
    s = act(s, { type: 'ROLL_DICE', playerId: 'a' }, low)
    expect([player(s, 'a').inJail, s.riggedDice]).toEqual([true, null])
  })

  it('must be dice', () => {
    for (const dice of [[0, 3], [3, 7], [1.5, 2], [3], ['3', '3']]) {
      expectImpossible(newGame(), { type: 'ADMIN_RIG_DICE', dice: dice as [number, number] })
    }
    // Also where they come from somewhere else, such as a saved game.
    const broken = edit(newGame(), (d) => void (d.riggedDice = [9, 9]))
    expect(act(broken, { type: 'ROLL_DICE', playerId: 'a' }, low)).toMatchObject({ dice: [1, 1], riggedDice: null })
  })
})

describe('a game that has been tampered with', () => {
  it('says so to its end, even when it was done in silence', () => {
    const rigged = admin(newGame(), { type: 'ADMIN_RIG_DICE', dice: [6, 4], silent: true })
    expect(act(rigged, { type: 'ROLL_DICE', playerId: 'a' }).isTampered).toBe(true)
    expect(act(newGame(), { type: 'ROLL_DICE', playerId: 'a' }).isTampered).toBeUndefined()
    expect(admin(newGame(), { type: 'ADMIN_LOAD_STATE', state: JSON.parse(JSON.stringify(rigged)) }).isTampered).toBe(true)
  })
})

describe('money', () => {
  it('is set to an amount, or changed by one but never below zero', () => {
    const s = newGame()
    expect(player(admin(s, { type: 'ADMIN_SET_CASH', playerId: 'c', amount: 77 }), 'c').cash).toBe(77)
    expect(player(admin(s, { type: 'ADMIN_SET_CASH', playerId: 'c', delta: 500 }), 'c').cash).toBe(2500)
    expect(player(admin(s, { type: 'ADMIN_SET_CASH', playerId: 'c', delta: -5000 }), 'c').cash).toBe(0)
    for (const amount of [-1, 0.5, NaN, 2_000_000]) expectImpossible(s, { type: 'ADMIN_SET_CASH', playerId: 'c', amount })
    expectImpossible(s, { type: 'ADMIN_SET_CASH', playerId: 'nobody', amount: 1 }, 'Không có người chơi này trong ván.')
  })

  it('that a bid was made with ends the auction when it is gone', () => {
    const bid = act(act(landOn(newGame(), HA_LONG), { type: 'DECLINE_BUY', playerId: 'a' }), { type: 'PLACE_BID', playerId: 'b', amount: 300 })
    expect(admin(bid, { type: 'ADMIN_SET_CASH', playerId: 'b', amount: 300 }).phase).toBe('AUCTION')
    expect(admin(bid, { type: 'ADMIN_SET_CASH', playerId: 'b', amount: 299 })).toMatchObject({ phase: 'END_TURN', auction: null })
  })
})

describe('teleport', () => {
  it('only moves the figure', () => {
    const s = admin(newGame(), { type: 'ADMIN_TELEPORT', playerId: 'b', tileId: HOAN_KIEM, triggerLanding: false })
    expect([player(s, 'b').position, s.phase, current(s), player(s, 'b').cash]).toEqual([HOAN_KIEM, 'ROLL', 'a', 2000])
    const jailed = admin(newGame(), { type: 'ADMIN_SET_JAIL', playerId: 'b', inJail: true })
    expect(player(admin(jailed, { type: 'ADMIN_TELEPORT', playerId: 'b', tileId: 3, triggerLanding: false }), 'b').inJail).toBe(false)
  })

  it('or has it land there: to buy, to pay, to draw a card, or on GO', () => {
    const go = (s: GameState, tileId: number, playerId = 'a') => admin(s, { type: 'ADMIN_TELEPORT', playerId, tileId, triggerLanding: true })
    expect(go(newGame(), HOAN_KIEM)).toMatchObject({ phase: 'ACTION', choice: 'BUY' })
    const rented = go(own(newGame(), 'b', [HOAN_KIEM], { level: 2 }), HOAN_KIEM)
    expect([player(rented, 'a').cash, player(rented, 'b').cash]).toEqual([1100, 2900])
    expect(kinds(go(newGame(), 22))).toContain('CARD')
    expect(player(go(newGame(), 30), 'a')).toMatchObject({ inJail: true, position: 10 })
    expect(player(go(newGame(), 0), 'a')).toMatchObject({ position: 0, cash: 2300 })
    // The way there is not walked, so nobody comes past GO.
    expect(player(go(setPlayer(newGame(), 'a', { position: 35 }), 20), 'a').cash).toBe(2000)
  })

  it('gives the turn to whoever lands', () => {
    const s = admin(newGame(), { type: 'ADMIN_TELEPORT', playerId: 'c', tileId: HA_LONG, triggerLanding: true })
    expect([current(s), s.turn, s.choice]).toEqual(['c', 2, 'BUY'])
  })
})

describe('deeds', () => {
  it('take an owner, a level and every mark, and leave the rest alone', () => {
    let s = admin(newGame(), { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, ownerId: 'b', level: 3 })
    expect(s.properties[HA_LONG]).toMatchObject({ ownerId: 'b', level: 3, mortgaged: false })
    s = admin(s, { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, festival: true, blackout: true })
    expect(s.properties[HA_LONG]).toEqual({ ownerId: 'b', level: 3, mortgaged: false, festivalUntil: 13, blackoutUntil: 5 })
    s = admin(s, { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, festival: false, ownerId: 'c' })
    expect(s.properties[HA_LONG]).toMatchObject({ ownerId: 'c', level: 3, festivalUntil: 0, blackoutUntil: 5 })
    s = admin(s, { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, mortgaged: true })
    expect(s.properties[HA_LONG]).toMatchObject({ level: 0, mortgaged: true })
    s = admin(s, { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, level: 1 })
    expect(s.properties[HA_LONG]).toMatchObject({ level: 1, mortgaged: false })
    s = admin(s, { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, ownerId: null })
    expect(s.properties[HA_LONG]).toEqual(newGame().properties[HA_LONG])
  })

  it('do not take what the board has no room for', () => {
    expectImpossible(newGame(), { type: 'ADMIN_SET_PROPERTY', tileId: 0, ownerId: 'a' }, 'Ô này không mua bán được.')
    expectImpossible(newGame(), { type: 'ADMIN_SET_PROPERTY', tileId: 5, ownerId: 'a', level: 1 }, 'Chỉ xây được nhà trên ô đất có màu.')
    expectImpossible(newGame(), { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, level: 1 }, 'Ô này chưa có chủ. Hãy chọn chủ trước.')
    expectImpossible(newGame(), { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, ownerId: 'nobody' }, 'Người này không còn trong ván.')
  })

  it('end the decision about a tile that is no longer for sale', () => {
    const buying = landOn(newGame(), HA_LONG)
    expect(admin(buying, { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, ownerId: 'd' })).toMatchObject({ phase: 'END_TURN', choice: null })
    expect(admin(buying, { type: 'ADMIN_SET_PROPERTY', tileId: 1, ownerId: 'd' }).choice).toBe('BUY')
    const auction = act(buying, { type: 'DECLINE_BUY', playerId: 'a' })
    expect(admin(auction, { type: 'ADMIN_SET_PROPERTY', tileId: HA_LONG, ownerId: 'd' }).auction).toBeNull()
  })

  it('come as a whole color, and three of them win', () => {
    const one = admin(newGame(), { type: 'ADMIN_GRANT_MONOPOLY', playerId: 'b', groups: ['PINK'] })
    expect([completeColors(one, 'b'), kinds(one), one.phase]).toEqual([['PINK'], ['ADMIN', 'MONOPOLY'], 'ROLL'])
    const groups: ColorGroup[] = ['BROWN', 'PINK', 'RED']
    expect(admin(newGame(), { type: 'ADMIN_GRANT_MONOPOLY', playerId: 'b', groups })).toMatchObject({
      phase: 'GAME_OVER', winnerId: 'b', endReason: 'TRIPLE_MONOPOLY',
    })
    expect(admin(newGame(4, SURVIVAL), { type: 'ADMIN_GRANT_MONOPOLY', playerId: 'b', groups }).phase).toBe('ROLL')
  })

  it.each([2, 3, 4])('make for the middle of a game of %i, and go back to the bank', (count) => {
    const s = admin(newGame(count), { type: 'ADMIN_APPLY_PRESET', preset: 'MID_GAME' })
    const props = Object.values(s.properties)
    for (const { id } of s.players) {
      const levels = props.filter(({ ownerId }) => ownerId === id).map(({ level }) => level)
      expect(new Set(levels)).toEqual(new Set([1, 2, 3]))
      expect(completeColors(s, id)).toEqual([])
    }
    expect([props.filter((p) => p.festivalUntil).length, props.filter((p) => p.blackoutUntil).length]).toEqual([1, 1])
    expect(admin(s, { type: 'ADMIN_APPLY_PRESET', preset: 'RESET_BOARD' }).properties).toEqual(newGame().properties)
  })
})

describe('jail and cards', () => {
  it('locks up whoever is on turn, and ends their turn', () => {
    const s = admin(landOn(newGame(), HA_LONG), { type: 'ADMIN_SET_JAIL', playerId: 'a', inJail: true })
    expect([player(s, 'a').inJail, s.phase, s.choice]).toEqual([true, 'END_TURN', null])
    const out = admin(s, { type: 'ADMIN_SET_JAIL', playerId: 'a', inJail: false })
    expect([player(out, 'a').inJail, player(out, 'a').position]).toEqual([false, 10])
  })

  it('locks up somebody else without stopping the turn that is going on', () => {
    const s = admin(newGame(), { type: 'ADMIN_SET_JAIL', playerId: 'b', inJail: true })
    expect([player(s, 'b').inJail, current(s), s.phase]).toEqual([true, 'a', 'ROLL'])
  })

  it('hands out cards that open the cell', () => {
    let s = admin(newGame(), { type: 'ADMIN_SET_JAIL', playerId: 'a', getOutOfJailCards: 3 })
    s = admin(s, { type: 'ADMIN_SET_JAIL', playerId: 'b', getOutOfJailCards: 1 })
    s = admin(s, { type: 'ADMIN_SET_JAIL', playerId: 'a', getOutOfJailCards: 2 })
    expect(s.players.map(({ jailCards }) => jailCards.length)).toEqual([2, 1, 0, 0])
    s = admin(admin(s, { type: 'ADMIN_SET_JAIL', playerId: 'a', inJail: true }), { type: 'ADMIN_FORCE_NEXT_TURN', targetPlayerId: 'a' })
    expect(player(act(s, { type: 'USE_JAIL_CARD', playerId: 'a' }), 'a')).toMatchObject({ inJail: false, jailCards: expect.objectContaining({ length: 1 }) })
  })

  it.each(CARDS.map(({ id, deck }) => [id, deck] as const))('plays %s for whoever is chosen', (id, deck) => {
    const mid = admin(newGame(), { type: 'ADMIN_APPLY_PRESET', preset: 'MID_GAME' })
    const jailed = admin(mid, { type: 'ADMIN_SET_JAIL', playerId: 'b', inJail: true })
    for (const s of [mid, jailed]) {
      const next = admin(s, { type: 'ADMIN_TRIGGER_CARD', playerId: 'b', deck, cardId: id, silent: true })
      expect(next.news[0]).toMatchObject({ kind: 'CARD', playerId: 'b', cardId: id })
      expect([current(next), next.lastCard]).toEqual(['b', { playerId: 'b', cardId: id }])
    }
  })

  it('knows which card is in which deck, and that there is only one of each', () => {
    const free = cardId('CHANCE', ({ kind }) => kind === 'JAIL_FREE')
    expectImpossible(newGame(), { type: 'ADMIN_TRIGGER_CARD', playerId: 'a', deck: 'FORTUNE', cardId: free }, 'Không có lá này trong bộ bài.')
    expectImpossible(newGame(), { type: 'ADMIN_TRIGGER_CARD', playerId: 'a', deck: 'CHANCE', cardId: 'x' }, 'Không có lá này trong bộ bài.')
    const held = admin(newGame(), { type: 'ADMIN_TRIGGER_CARD', playerId: 'a', deck: 'CHANCE', cardId: free })
    expectImpossible(held, { type: 'ADMIN_TRIGGER_CARD', playerId: 'b', deck: 'CHANCE', cardId: free }, 'Lá này đang có người giữ.')
  })
})

describe('a forced debt', () => {
  it('has to be raised, however rich its debtor was', () => {
    const s = admin(own(newGame(), 'a', [HOAN_KIEM]), { type: 'ADMIN_FORCE_DEBT', playerId: 'a', amount: 150 })
    expect(s).toMatchObject({ phase: 'DEBT_RESOLUTION', debts: [{ debtorId: 'a', creditorId: null, amount: 150 }] })
    expect(player(s, 'a').cash).toBe(0)
    const paid = act(s, { type: 'MORTGAGE', playerId: 'a', tile: HOAN_KIEM })
    expect([paid.phase, player(paid, 'a').cash]).toEqual(['ROLL', 80])
  })

  it('leaves alone what somebody has who could not pay it anyway', () => {
    const s = admin(setPlayer(newGame(), 'b', { cash: 100 }), { type: 'ADMIN_FORCE_DEBT', playerId: 'b', amount: 150 })
    expect([s.phase, player(s, 'b').cash, current(s)]).toEqual(['DEBT_RESOLUTION', 100, 'a'])
    expectImpossible(newGame(), { type: 'ADMIN_FORCE_DEBT', playerId: 'b', amount: 0 })
  })

  it('calls off an auction, whose countdown could not end it any more', () => {
    const auction = act(landOn(newGame(), HA_LONG), { type: 'DECLINE_BUY', playerId: 'a' })
    expect(admin(auction, { type: 'ADMIN_FORCE_DEBT', playerId: 'c', amount: 150 }).auction).toBeNull()
  })
})

describe('a forced bankruptcy', () => {
  it('writes down who went first, for the places at the end', () => {
    let s = own(newGame(), 'b', [1, 3])
    s = admin(s, { type: 'ADMIN_FORCE_BANKRUPT', playerId: 'b' })
    expect([s.eliminatedOrder, s.properties[1].ownerId, current(s)]).toEqual([['b'], null, 'a'])
    expectImpossible(s, { type: 'ADMIN_SET_CASH', playerId: 'b', amount: 1 }, 'B đã phá sản.')
    s = admin(s, { type: 'ADMIN_FORCE_BANKRUPT', playerId: 'a' })
    expect([s.eliminatedOrder, current(s), s.turn]).toEqual([['b', 'a'], 'c', 2])
    s = admin(s, { type: 'ADMIN_FORCE_BANKRUPT', playerId: 'd' })
    expect(s).toMatchObject({ phase: 'GAME_OVER', winnerId: 'c', endReason: 'BANKRUPTCY' })
    expect(getFinalRankings(s).map(({ id }) => id)).toEqual(['c', 'd', 'a', 'b'])
    expectImpossible(s, { type: 'ADMIN_FORCE_NEXT_TURN' }, expect.stringContaining('Ván đã kết thúc'))
  })

  it('calls off an auction, where the bankrupt could still bid', () => {
    const auction = act(landOn(newGame(), HA_LONG), { type: 'DECLINE_BUY', playerId: 'a' })
    expect(admin(auction, { type: 'ADMIN_FORCE_BANKRUPT', playerId: 'c' })).toMatchObject({ phase: 'END_TURN', auction: null })
  })

  it('hands everything to whoever is owed something', () => {
    const owing = landOn(setPlayer(own(own(newGame(), 'b', [39], { level: 3 }), 'a', [1]), 'a', { cash: 10 }), 39)
    expect(owing.phase).toBe('DEBT_RESOLUTION')
    expect(admin(owing, { type: 'ADMIN_FORCE_BANKRUPT', playerId: 'a' }).properties[1].ownerId).toBe('b')
  })
})

describe('the next turn', () => {
  it('starts whatever everybody is waiting for, for the next player or a chosen one', () => {
    const debt = admin(newGame(), { type: 'ADMIN_FORCE_DEBT', playerId: 'a', amount: 150 })
    expect(admin(debt, { type: 'ADMIN_FORCE_NEXT_TURN' })).toMatchObject({ phase: 'ROLL', currentPlayerIndex: 1, turn: 2, debts: [] })
    expect(admin(debt, { type: 'ADMIN_FORCE_NEXT_TURN', targetPlayerId: 'd' }).currentPlayerIndex).toBe(3)
    expect(admin(debt, { type: 'ADMIN_FORCE_NEXT_TURN', targetPlayerId: 'a' })).toMatchObject({ currentPlayerIndex: 0, turn: 2 })
  })
})

describe('a saved game', () => {
  const busy = () => landOn(admin(newGame(), { type: 'ADMIN_APPLY_PRESET', preset: 'MID_GAME' }), 6)

  it('comes back as it was', () => {
    const { news: _, ...saved } = busy()
    const loaded = admin(newGame(), { type: 'ADMIN_LOAD_STATE', state: JSON.parse(JSON.stringify(busy())), silent: true })
    expect(loaded).toEqual({ ...saved, news: [] })
  })

  it('is played on by the people of this room, under their own ids and names', () => {
    const others = seats(4).map((seat, i) => ({ ...seat, id: `id-${i}`, name: `Người ${i}` }))
    const room = applyAction(createLobby('id-0', others, NO_RULES), { type: 'START_GAME', playerId: 'id-0' }, low)
    const loaded = admin(room, { type: 'ADMIN_LOAD_STATE', state: busy() })
    expect(loaded.players.map(({ id, name }) => [id, name])).toEqual(others.map(({ id, name }) => [id, name]))
    expect(loaded.hostId).toBe('id-0')
    expect(JSON.stringify(loaded)).not.toMatch(/"[abcd]"/)
    expect(loaded.players.map(({ cash }) => cash)).toEqual(busy().players.map(({ cash }) => cash))
  })

  it('can bring a finished game back to life', () => {
    const over = admin(newGame(2), { type: 'ADMIN_FORCE_BANKRUPT', playerId: 'b' })
    expect(admin(over, { type: 'ADMIN_LOAD_STATE', state: newGame(2) })).toMatchObject({ phase: 'ROLL', winnerId: null })
  })

  it('has to be one', () => {
    const load = (state: unknown) => expectImpossible(newGame(), { type: 'ADMIN_LOAD_STATE', state }, 'Đoạn JSON này không phải một thế cờ hợp lệ.')
    for (const junk of [null, 7, 'x', [], {}, { players: [1, 2] }, { players: [{}, {}], rules: {}, decks: {}, properties: {} }]) load(junk)
    // Without any one of its parts, or with nonsense in it, it is none either.
    const whole = busy()
    const spare = ['phase', 'hostId', 'trade', 'news', 'riggedDice', 'isTampered']
    for (const key of Object.keys(whole)) {
      if (spare.includes(key)) continue
      const { [key as keyof GameState]: _, ...rest } = whole
      load(rest)
      load({ ...whole, [key]: 'x' })
    }
    load(edit(whole, (d) => void (d.players[1].position = 40)))
    load(edit(whole, (d) => void (d.players[1].cash = -5)))
    load(edit(whole, (d) => void (d.players[1].id = 'a')))
    load(edit(whole, (d) => void (d.properties[1].ownerId = 'z')))
    load(edit(whole, (d) => void (d.properties[5].level = 2)))
    load(edit(whole, (d) => void (d.riggedDice = [0, 1])))
    load({ ...whole, junk: 'x'.repeat(12_000) })
    expectImpossible(newGame(3), { type: 'ADMIN_LOAD_STATE', state: whole }, 'Thế cờ này có 4 người, còn ván đang chơi có 3 người.')
  })
})

it('tells the table, unless it is to be silent about it', () => {
  const action = { type: 'ADMIN_SET_CASH', playerId: 'b', amount: 5 } as const
  expect(admin(newGame(), action).news).toEqual([{ playerId: 'b', kind: 'ADMIN', action: 'ADMIN_SET_CASH' }])
  expect(admin(newGame(), { ...action, silent: true }).news).toEqual([])
})

it('waits for a game to start', () => {
  expectImpossible(createLobby('a', seats(2), NO_RULES), { type: 'ADMIN_FORCE_NEXT_TURN' }, 'Ván chưa bắt đầu nên chưa chỉnh được.')
})

it('is nothing that a player could do: the reducer refuses every one of these, even from the host', () => {
  const s = newGame()
  const edits: AdminAction[] = [
    { type: 'ADMIN_RIG_DICE', dice: [6, 6] },
    { type: 'ADMIN_SET_CASH', playerId: 'a', amount: 9999 },
    { type: 'ADMIN_TELEPORT', playerId: 'a', tileId: 1, triggerLanding: true },
    { type: 'ADMIN_SET_PROPERTY', tileId: 39, ownerId: 'a' },
    { type: 'ADMIN_GRANT_MONOPOLY', playerId: 'a', groups: ['RED'] },
    { type: 'ADMIN_SET_JAIL', playerId: 'b', inJail: true },
    { type: 'ADMIN_TRIGGER_CARD', playerId: 'a', deck: 'CHANCE', cardId: 'CHANCE-1' },
    { type: 'ADMIN_FORCE_DEBT', playerId: 'b', amount: 1 },
    { type: 'ADMIN_FORCE_BANKRUPT', playerId: 'b' },
    { type: 'ADMIN_FORCE_NEXT_TURN' },
    { type: 'ADMIN_APPLY_PRESET', preset: 'RESET_BOARD' },
    { type: 'ADMIN_LOAD_STATE', state: s },
  ]
  for (const action of edits) {
    for (const playerId of ['a', 'b']) expectRefused(s, { ...action, playerId } as unknown as GameAction, 'Thao tác không hợp lệ.')
  }
})

it('never breaks a game of bots, whatever is changed and whenever', () => {
  const seen = new Set<string>()
  for (let seed = 1; seed <= 25; seed++) {
    const rng = seededRng(seed)
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]
    const anybody = () => pick(['a', 'b', 'c', 'd'])
    const flag = () => pick([true, false, undefined])
    const edits: ((s: GameState) => AdminAction)[] = [
      () => ({ type: 'ADMIN_RIG_DICE', dice: pick([null, [3, 3], [6, 1]]), lock: flag(), rolls: pick([1, 3]) }),
      () => ({ type: 'ADMIN_SET_CASH', playerId: anybody(), delta: pick([500, -500, -3000]) }),
      () => ({ type: 'ADMIN_TELEPORT', playerId: anybody(), tileId: Math.floor(rng() * 40), triggerLanding: rng() < 0.6 }),
      () => ({
        type: 'ADMIN_SET_PROPERTY', tileId: pick(OWNABLE_TILES), ownerId: pick([null, undefined, anybody()]),
        level: pick<Level | undefined>([undefined, 0, 1, 2, 3]), mortgaged: flag(), festival: flag(), blackout: flag(),
      }),
      () => ({ type: 'ADMIN_GRANT_MONOPOLY', playerId: anybody(), groups: [pick<ColorGroup>(['BROWN', 'PINK', 'GREEN'])] }),
      () => ({ type: 'ADMIN_SET_JAIL', playerId: anybody(), inJail: flag(), getOutOfJailCards: pick([undefined, 0, 2]) }),
      () => ({ type: 'ADMIN_TRIGGER_CARD', playerId: anybody(), ...(({ deck, id }) => ({ deck, cardId: id }))(pick(CARDS)) }),
      () => ({ type: 'ADMIN_FORCE_DEBT', playerId: anybody(), amount: pick([50, 150, 900]) }),
      () => ({ type: 'ADMIN_FORCE_NEXT_TURN', targetPlayerId: pick([undefined, anybody()]) }),
      () => ({ type: 'ADMIN_APPLY_PRESET', preset: pick(['MID_GAME', 'RESET_BOARD'] as const) }),
      (s) => ({ type: 'ADMIN_LOAD_STATE', state: s }),
      () => (rng() < 0.05 ? { type: 'ADMIN_FORCE_BANKRUPT', playerId: anybody() } : { type: 'ADMIN_RIG_DICE', dice: null }),
    ]
    let s = newGame(4, pick([{}, SURVIVAL, { freeParkingJackpot: true }]), ['AGGRESSIVE', 'TRADER', 'CAUTIOUS', 'TRADER'])
    for (let step = 0; step < 400 && s.phase !== 'GAME_OVER'; step++) {
      if (rng() < 0.25) {
        const action = pick(edits)(s)
        const next = applyAdminAction(s, action, rng)
        if (next !== s) seen.add(`${action.type} ${s.phase}`)
        s = next
      } else {
        const ids = s.trade ? [s.trade.toId] : s.players.map(({ id }) => id)
        const move = ids.map((id) => decideBotAction(s, id)).find((action) => action !== null)
        if (!move) throw new Error(`nobody can go on from ${s.phase}`)
        const next = applyAction(s, move, rng)
        expect(next, `${move.type} in ${s.phase}`).not.toBe(s)
        s = next
      }
      expect(brokenInvariants(s)).toEqual([])
    }
  }
  // Nearly every edit has met nearly every phase.
  expect(seen.size).toBeGreaterThan(60)
})
