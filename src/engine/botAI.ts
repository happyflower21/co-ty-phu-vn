import { deedAt, OWNABLE_TILES, setOf } from './boardData'
import {
  activePlayerId,
  applyAction,
  canTarget,
  getActionError,
  getRent,
  JAIL_FINE,
  MIN_RAISE,
  mortgageValue,
  unmortgageCost,
} from './reducer'
import type { BotPersonality, GameAction, GameState, Player, StreetTile, TradeSide } from './types'

interface Style {
  /** Cash kept aside when spending is optional. */
  reserve: number
  /** How far above a deed's worth the bot will go. */
  appetite: number
  maxHouses: number
  /** Dice total from which the bot brings up a trade that turn, so nobody is nagged every round. */
  offersFrom: number
  /** How much richer an offer must leave the bot before it accepts. */
  minTradeGain: number
}

const STYLES: Record<BotPersonality, Style> = {
  AGGRESSIVE: { reserve: 300, appetite: 1.4, maxHouses: 5, offersFrom: 9, minTradeGain: 0 },
  TRADER: { reserve: 1200, appetite: 1.2, maxHouses: 4, offersFrom: 6, minTradeGain: 0 },
  CAUTIOUS: { reserve: 2000, appetite: 1, maxHouses: 3, offersFrom: 9, minTradeGain: 500 },
}

/** With this many deeds still for sale, walking the board beats sitting safely in jail. */
const LAND_RUSH = 6

type DeedAction = 'BUILD_HOUSE' | 'SELL_HOUSE' | 'MORTGAGE' | 'UNMORTGAGE'

/**
 * The bot's next action, or null when the game is not waiting for it.
 * Never returns null while it is: a bot whose own offer is still unanswered withdraws it,
 * so the host should wait longer than usual before asking a bot that has an offer pending.
 */
export function decideBotAction(s: GameState, botId: string): GameAction | null {
  const bot = s.players.find((p) => p.id === botId)
  if (!bot?.bot) return null
  const style = STYLES[bot.bot]
  const playerId = bot.id

  if (s.phase === 'AUCTION') return decideBid(s, bot, style)
  if (s.trade && [s.trade.toId, s.trade.fromId].includes(playerId)) {
    const accept = s.trade.toId === playerId && likesTrade(s, playerId)
    return { type: 'RESPOND_TRADE', playerId, tradeId: s.trade.id, accept }
  }
  if (playerId !== activePlayerId(s)) return null

  switch (s.phase) {
    case 'ROLL':
      if (bot.inJail && OWNABLE_TILES.filter((i) => !s.properties[i].ownerId).length >= LAND_RUSH) {
        if (bot.jailCards.length > 0) return { type: 'USE_JAIL_CARD', playerId }
        if (bot.cash - JAIL_FINE >= style.reserve) return { type: 'PAY_JAIL_FINE', playerId }
      }
      return { type: 'ROLL_DICE', playerId }
    case 'MOVING':
      return { type: 'FINISH_MOVE', playerId }
    case 'ACTION':
      return decideChoice(s, bot, style)
    case 'DEBT_RESOLUTION':
      return raiseCash(s, bot)
    case 'END_TURN':
      return manage(s, bot, style)
    default:
      return null
  }
}

// ---------- Valuation ----------

const holdsRestOfSet = (s: GameState, playerId: string, index: number): boolean =>
  setOf(index).every((i) => i === index || s.properties[i].ownerId === playerId)

/** What a deed is worth to the player, in cash, given who owns the rest of its set. */
export function deedWorth(s: GameState, playerId: string, index: number): number {
  const { kind, price } = deedAt(index)
  const others = setOf(index).filter((i) => i !== index).map((i) => s.properties[i].ownerId)
  const mine = others.filter((id) => id === playerId).length
  if (kind !== 'STREET') return price * (1 + 0.25 * mine)
  if (mine === others.length) return price * 2.2 // completes the set, houses can go up
  if (others[0] && others.every((id) => id === others[0])) return price * 1.6 // stops a rival's set
  const isContested = others.some((id) => id && id !== playerId)
  return price * (isContested ? 0.9 : 1 + 0.3 * mine)
}

/** The most the bot pays for a deed. Finishing or blocking a set is worth dipping into the reserve. */
function priceLimit(s: GameState, bot: Player, style: Style, index: number): number {
  const worth = deedWorth(s, bot.id, index)
  const isKeyDeed = worth > deedAt(index).price * 1.5
  const budget = bot.cash - (isKeyDeed ? style.reserve / 3 : style.reserve)
  return Math.floor(Math.min(worth * style.appetite, budget))
}

/** Cash below the reserve counts double: running dry is how bots go bankrupt. */
function wealth(s: GameState, playerId: string, reserve: number): number {
  const { cash, jailCards } = s.players.find((p) => p.id === playerId)!
  return OWNABLE_TILES.reduce((sum, i) => {
    const { ownerId, mortgaged } = s.properties[i]
    if (ownerId !== playerId) return sum
    return sum + deedWorth(s, playerId, i) * (mortgaged ? 0.5 : 1)
  }, cash + Math.min(cash, reserve) + jailCards.length * JAIL_FINE)
}

/** Whether the pending offer pays off for the player. Humans are judged like a TRADER. */
function likesTrade(s: GameState, playerId: string): boolean {
  const { id, toId } = s.trade!
  const { reserve, minTradeGain } = STYLES[s.players.find((p) => p.id === playerId)!.bot ?? 'TRADER']
  const accept: GameAction = { type: 'RESPOND_TRADE', playerId: toId, tradeId: id, accept: true }
  const after = applyAction(s, accept, () => 0) // unchanged, so no gain, if it can no longer go through
  return wealth(after, playerId, reserve) - wealth(s, playerId, reserve) > minTradeGain
}

// ---------- Decisions ----------

/** The tile with the highest score, or undefined when there is none. */
const bestTile = (tiles: number[], score: (index: number) => number): number | undefined =>
  tiles.sort((a, b) => score(b) - score(a))[0]

const legalTiles = (s: GameState, playerId: string, type: DeedAction): number[] =>
  OWNABLE_TILES.filter((tile) => !getActionError(s, { type, playerId, tile }))

/** Rent gained per đồng spent by going from `houses` to one more. */
function houseYield(index: number, houses: number): number {
  const { rents, houseCost } = deedAt(index) as StreetTile
  return (rents[houses + 1] - rents[houses]) / houseCost
}

function decideBid(s: GameState, bot: Player, style: Style): GameAction | null {
  const { tile, bidderIds, highestBid, highestBidderId } = s.auction!
  if (!bidderIds.includes(bot.id) || highestBidderId === bot.id) return null
  const limit = priceLimit(s, bot, style, tile)
  // Opening at the pawn value is risk-free; after that, climb in steps a person can follow.
  const step = Math.max(MIN_RAISE, Math.round(deedAt(tile).price / 1000) * 50)
  const amount = highestBid === 0 ? Math.min(mortgageValue(tile), limit) : highestBid + step
  return amount >= highestBid + MIN_RAISE && amount <= limit
    ? { type: 'PLACE_BID', playerId: bot.id, amount }
    : { type: 'PASS_BID', playerId: bot.id }
}

function decideChoice(s: GameState, bot: Player, style: Style): GameAction {
  const playerId = bot.id
  if (s.choice === 'BUY') {
    const isWorthIt = priceLimit(s, bot, style, bot.position) >= deedAt(bot.position).price
    return { type: isWorthIt ? 'BUY_PROPERTY' : 'DECLINE_BUY', playerId }
  }
  // The highest rent gains the most from a festival and loses the most to a blackout.
  const choice = s.choice!
  const targets = OWNABLE_TILES.filter((i) => canTarget(s, playerId, choice, i))
  const tile = bestTile(targets, (i) => getRent(s, i))!
  return { type: choice === 'FESTIVAL' ? 'APPLY_FESTIVAL' : 'APPLY_BLACKOUT', playerId, tile }
}

/** Pawning costs little to undo while a sold house loses half its price, so houses go last. */
function raiseCash(s: GameState, bot: Player): GameAction {
  const playerId = bot.id
  const bankruptcy: GameAction = { type: 'DECLARE_BANKRUPTCY', playerId }
  if (!getActionError(s, bankruptcy)) return bankruptcy

  const deed = bestTile(legalTiles(s, playerId, 'MORTGAGE'), (i) => -deedWorth(s, playerId, i))
  if (deed !== undefined) return { type: 'MORTGAGE', playerId, tile: deed }

  // Not bankrupt and nothing left to pawn, so there is a house to sell.
  const house = bestTile(
    legalTiles(s, playerId, 'SELL_HOUSE'),
    (i) => -houseYield(i, s.properties[i].houses - 1),
  )!
  return { type: 'SELL_HOUSE', playerId, tile: house }
}

function manage(s: GameState, bot: Player, style: Style): GameAction {
  const playerId = bot.id
  const canSpend = (cost: number) => bot.cash - cost >= style.reserve

  const site = bestTile(
    legalTiles(s, playerId, 'BUILD_HOUSE').filter(
      (i) => s.properties[i].houses < style.maxHouses && canSpend((deedAt(i) as StreetTile).houseCost),
    ),
    (i) => houseYield(i, s.properties[i].houses),
  )
  if (site !== undefined) return { type: 'BUILD_HOUSE', playerId, tile: site }

  const pawned = bestTile(
    legalTiles(s, playerId, 'UNMORTGAGE').filter((i) => canSpend(unmortgageCost(i))),
    (i) => deedWorth(s, playerId, i),
  )
  if (pawned !== undefined) return { type: 'UNMORTGAGE', playerId, tile: pawned }

  const isTalkative = s.tradesThisTurn === 0 && s.dice![0] + s.dice![1] >= style.offersFrom
  return (isTalkative && findOffer(s, playerId)) || { type: 'END_TURN', playerId }
}

/**
 * Offers cash, or else a deed its owner is missing, for the last deed of one of the bot's sets,
 * provided both sides should like the deal.
 */
function findOffer(s: GameState, playerId: string): GameAction | null {
  const side = (cash: number, tiles: number[]): TradeSide => ({ cash, tiles, jailCards: 0 })
  const isStreet = (i: number) => deedAt(i).kind === 'STREET'

  for (const wanted of OWNABLE_TILES.filter(isStreet)) {
    const toId = s.properties[wanted].ownerId
    if (!toId || toId === playerId || !holdsRestOfSet(s, playerId, wanted)) continue

    const cash = Math.round((deedAt(wanted).price * 1.8) / 50) * 50
    const swaps = OWNABLE_TILES.filter(
      (i) => isStreet(i) && s.properties[i].ownerId === playerId && holdsRestOfSet(s, toId, i),
    )
    for (const give of [side(cash, []), ...swaps.map((i) => side(0, [i]))]) {
      const offer: GameAction = { type: 'PROPOSE_TRADE', playerId, toId, give, receive: side(0, [wanted]) }
      if (getActionError(s, offer)) continue // usually: not enough cash
      const proposed = applyAction(s, offer, () => 0)
      if (likesTrade(proposed, playerId) && likesTrade(proposed, toId)) return offer
    }
  }
  return null
}
