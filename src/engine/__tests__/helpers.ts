import { expect } from 'vitest'
import { deedAt, OWNABLE_TILES } from '../boardData'
import { CARDS } from '../cardsData'
import { applyAction, completeColors, createLobby, getActionError, tradeAnswererId, WINNING_COLORS } from '../reducer'
import type {
  BotPersonality,
  CardEffect,
  DeckKind,
  GameAction,
  GameState,
  HouseRules,
  Player,
  PropertyState,
  Rng,
  Seat,
} from '../types'

export const NO_RULES: HouseRules = {
  speedMode: false,
  freeParkingJackpot: false,
  doubleGoBonus: false,
  startingCash: 2000,
  matchDurationSec: 900,
  survivalMode: false,
}

/** Until a single player is left. */
export const SURVIVAL: Partial<HouseRules> = { matchDurationSec: null, survivalMode: true }

export const seats = (count: number, bots: BotPersonality[] = []): Seat[] =>
  ['a', 'b', 'c', 'd', 'e']
    .slice(0, count)
    .map((id, i) => ({ id, name: id.toUpperCase(), token: 'PHO', dice: 'CREAM', bot: bots[i] ?? null }))

/** A started game: player "a" is the host and rolls first. */
export function newGame(count = 4, rules: Partial<HouseRules> = {}, bots: BotPersonality[] = []): GameState {
  const lobby = createLobby('a', seats(count, bots), { ...NO_RULES, ...rules })
  return act(lobby, { type: 'START_GAME', playerId: 'a' })
}

/** Frozen all the way down, so a reducer that mutates its input throws. */
export function freeze<T>(value: T): T {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze)
  return value
}

/** Applies an action that must be legal. */
export function act(s: GameState, action: GameAction, rng: Rng = () => 0): GameState {
  expect(getActionError(s, action)).toBeNull()
  return applyAction(freeze(s), action, rng)
}

/** Pass the exact `reason` when an action could also be refused for an unrelated one. */
export function expectRefused(s: GameState, action: GameAction, reason: unknown = expect.any(String)): void {
  expect(getActionError(s, action), `${action.type} by ${action.playerId} in ${s.phase}`).toEqual(reason)
  expect(applyAction(freeze(s), action, () => 0)).toBe(s)
}

export function edit(s: GameState, change: (draft: GameState) => void): GameState {
  const draft = structuredClone(s)
  change(draft)
  return draft
}

export const player = (s: GameState, id: string): Player => s.players.find((p) => p.id === id)!

export const current = (s: GameState): string => s.players[s.currentPlayerIndex].id

export const setPlayer = (s: GameState, id: string, patch: Partial<Player>): GameState =>
  edit(s, (d) => void Object.assign(player(d, id), patch))

export const own = (
  s: GameState,
  ownerId: string,
  tiles: number[],
  patch: Partial<PropertyState> = {},
): GameState =>
  edit(s, (d) => {
    for (const i of tiles) Object.assign(d.properties[i], { ownerId, ...patch })
  })

/** Rolls the given dice for the current player and finishes the walk, if there is one. */
export function roll(s: GameState, d1: number, d2: number): GameState {
  const playerId = current(s)
  const pips = [d1, d2]
  const rolled = act(s, { type: 'ROLL_DICE', playerId }, () => (pips.shift()! - 0.5) / 6)
  return rolled.phase === 'MOVING' ? act(rolled, { type: 'FINISH_MOVE', playerId }) : rolled
}

/** Walks the current player onto `tile` with a 1 and a 2. */
export const landOn = (s: GameState, tile: number): GameState =>
  roll(setPlayer(s, current(s), { position: (tile + 37) % 40 }), 1, 2)

export const cardId = (deck: DeckKind, matches: (effect: CardEffect) => boolean): string =>
  CARDS.find((card) => card.deck === deck && matches(card.effect))!.id

/** Lands the current player on a card tile whose deck is down to one matching card. */
export function draw(
  s: GameState,
  deck: DeckKind,
  matches: (effect: CardEffect) => boolean,
  tile = deck === 'CHANCE' ? 22 : 17,
): GameState {
  return landOn(edit(s, (d) => void (d.decks[deck] = [cardId(deck, matches)])), tile)
}

/** Ends the current turn without rolling. */
export const skipTurn = (s: GameState): GameState =>
  act(
    edit(s, (d) => void Object.assign(d, { phase: 'END_TURN', canRoll: false, choice: null })),
    { type: 'END_TURN', playerId: current(s) },
  )

/** mulberry32 */
export function seededRng(seed: number): Rng {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Everything that must hold after every single action, whatever the players did. */
export function brokenInvariants(s: GameState): string[] {
  const broken: string[] = []
  const check = (ok: boolean, message: string) => void (ok || broken.push(message))

  for (const p of s.players) {
    check(Number.isInteger(p.cash) && p.cash >= 0, `${p.id} has ${p.cash} cash`)
    check(!p.inJail || p.position === 10, `${p.id} is jailed at ${p.position}`)
    check(p.jailTurns < 3 && (p.inJail || p.jailTurns === 0), `${p.id} has ${p.jailTurns} jail turns`)
    if (p.bankrupt) check(p.cash === 0 && p.jailCards.length === 0, `${p.id} is bankrupt but owns things`)
    check(p.bankrupt === s.eliminatedOrder.includes(p.id), `${p.id} is out of the game in one place only`)
    check(p.bankrupt === (p.eliminatedAtTurn !== null), `${p.id} went bankrupt on turn ${p.eliminatedAtTurn}`)
  }
  const losers = s.eliminatedOrder.map((id) => player(s, id).eliminatedAtTurn!)
  check(losers.every((turn, i) => turn <= s.turn && turn >= (losers[i - 1] ?? 1)), 'bankruptcies are out of order')

  for (const i of OWNABLE_TILES) {
    const { ownerId, level, mortgaged } = s.properties[i]
    if (ownerId) check(!player(s, ownerId).bankrupt, `tile ${i} belongs to a bankrupt player`)
    else check(level === 0 && !mortgaged, `unowned tile ${i} is not clean`)
    if (level !== 0) {
      check([1, 2, 3].includes(level), `tile ${i} is at level ${level}`)
      check(deedAt(i).kind === 'STREET' && !mortgaged, `tile ${i} may not have a building`)
    }
  }

  const held = s.players.flatMap((p) => p.jailCards)
  const undrawn = [...s.decks.CHANCE, ...s.decks.FORTUNE]
  check(new Set([...held, ...undrawn]).size === held.length + undrawn.length, 'a card is in two places')

  const expectedPhase = s.winnerId
    ? 'GAME_OVER'
    : s.debts.length
      ? 'DEBT_RESOLUTION'
      : s.pendingSteps !== null
        ? 'MOVING'
        : s.auction
          ? 'AUCTION'
          : s.choice
            ? 'ACTION'
            : s.canRoll
              ? 'ROLL'
              : 'END_TURN'
  check(s.phase === expectedPhase, `phase is ${s.phase}, expected ${expectedPhase}`)
  check([s.pendingSteps !== null, s.auction, s.choice].filter(Boolean).length <= 1, 'two things pending at once')
  check((s.winnerId === null) === (s.endReason === null), 'a winner without a reason, or the other way round')
  if (s.winnerId) check(!player(s, s.winnerId).bankrupt, 'a bankrupt player has won')
  else {
    check(!s.players[s.currentPlayerIndex].bankrupt, 'a bankrupt player is on turn')
    const collected = Math.max(...s.players.map(({ id }) => completeColors(s, id).length))
    check(s.rules.survivalMode || collected < WINNING_COLORS, 'nobody noticed three colors')
  }
  if (s.auction?.highestBidderId) {
    check(s.auction.highestBid <= player(s, s.auction.highestBidderId).cash, 'the leader cannot pay their bid')
  }
  check(s.rules.freeParkingJackpot || s.jackpot === 0, 'jackpot grew with the rule off')
  if (s.trade) {
    const { id: tradeId, fromId } = s.trade
    const playerId = tradeAnswererId(s.trade)
    check(fromId === current(s), 'an offer outlived its turn')
    const error = getActionError(s, { type: 'RESPOND_TRADE', playerId, tradeId, accept: true })
    check(error === null, `an open offer went stale: ${error}`)
  }
  return broken
}
