import { BOARD, deedAt, JAIL_TILE, OWNABLE_TILES, setOf, STATION_RENTS, UTILITY_RENTS } from './boardData'
import { cardById, CARDS } from './cardsData'
import type {
  ColorGroup,
  DeckKind,
  EndReason,
  GameAction,
  GameEvent,
  GameState,
  HouseRules,
  Level,
  Phase,
  Player,
  PropertyState,
  Rng,
  Seat,
  TradeOffer,
  TradeSide,
} from './types'

const GO_BONUS = 300
export const JAIL_FINE = 100
export const MIN_RAISE = 20
/** What building levels 1 and 2 costs, relative to the base price, for whoever cannot wait after buying the land. */
const EARLY_BUILD = [1.2, 1.35]
/** What a street costs its new owner, relative to everything the old one would have paid at base prices. */
const BUYOUT = 1.5
/** This many colors in one hand, complete and free of mortgages, win the game on the spot, except in survival mode. */
export const WINNING_COLORS = 3
export const MAX_JAIL_TURNS = 3
export const FESTIVAL_ROUNDS = 3
export const BLACKOUT_ROUNDS = 1
/** Offers and counter-offers together. The clock of the turn waits for each of them, so there has to be an end to it. */
export const OFFERS_PER_TURN = 5

// ---------- Queries (also used by the bots and the UI) ----------

const round10 = (amount: number): number => Math.round(amount / 10) * 10

export const mortgageValue = (index: number): number => round10(deedAt(index).price / 2)

/** Rounded up, so that it always exceeds what the mortgage brought in. */
export const unmortgageCost = (index: number): number => Math.ceil((deedAt(index).price * 55) / 1000) * 10

const buildCosts = (index: number): readonly number[] => {
  const deed = deedAt(index)
  return deed.kind === 'STREET' ? deed.buildCosts : []
}

/** Base price of everything that stands on a tile. */
export const builtCost = (index: number, level: number): number =>
  buildCosts(index).slice(0, level).reduce((sum, cost) => sum + cost, 0)

/** Base price of the next level, for a street that is no hotel yet. */
export const nextLevelCost = (s: GameState, index: number): number => buildCosts(index)[s.properties[index].level]

/** Price of a tile without an owner when its first `level` levels are built right away. */
export const purchasePrice = (index: number, level: number): number =>
  EARLY_BUILD.slice(0, level).reduce((sum, factor, i) => sum + round10(buildCosts(index)[i] * factor), deedAt(index).price)

/** What an opponent who stands on a street pays its owner to take it over, building included. */
export const buyoutPrice = (s: GameState, index: number): number =>
  round10((deedAt(index).price + builtCost(index, s.properties[index].level)) * BUYOUT)

/** What tearing down the top level brings in. */
export const houseRefund = (index: number, level: number): number => round10(buildCosts(index)[level - 1] / 2)

const buildingRefund = (index: number, { level }: PropertyState): number =>
  buildCosts(index).slice(0, level).reduce((sum, _, i) => sum + houseRefund(index, i + 1), 0)

export const playerById = (s: GameState, id: string): Player => s.players.find((p) => p.id === id)!

export const playersInGame = (s: GameState): Player[] => s.players.filter((p) => !p.bankrupt)

/** Who has to act next outside of auctions: the first debtor, otherwise whoever's turn it is. */
export const activePlayerId = (s: GameState): string =>
  s.debts[0]?.debtorId ?? s.players[s.currentPlayerIndex].id

/** Who has to say yes or no to the offer on the table. */
export const tradeAnswererId = ({ fromId, toId, isCounter }: TradeOffer): string => (isCounter ? fromId : toId)

/** What a player on either side of an offer hands over and gets. */
export const tradeSidesOf = ({ fromId, give, receive }: TradeOffer, playerId: string): Pick<TradeOffer, 'give' | 'receive'> =>
  playerId === fromId ? { give, receive } : { give: receive, receive: give }

/** Whether one player owns every street of this color. */
export function isMonopoly(s: GameState, index: number): boolean {
  const { ownerId } = s.properties[index]
  return ownerId !== null && deedAt(index).kind === 'STREET' && setOf(index).every((i) => s.properties[i].ownerId === ownerId)
}

/** The colors that bring this player closer to winning: complete, and none of it mortgaged. */
export function completeColors(s: GameState, playerId: string): ColorGroup[] {
  return OWNABLE_TILES.flatMap((index) => {
    const deed = deedAt(index)
    const set = setOf(index)
    if (deed.kind !== 'STREET' || set[0] !== index) return []
    const isComplete = set.every((i) => s.properties[i].ownerId === playerId && !s.properties[i].mortgaged)
    return isComplete ? [deed.group] : []
  })
}

/** Cash, deeds at their price (half of it while mortgaged) and buildings at base price. Open debts count as paid. */
export function netWorth(s: GameState, playerId: string): number {
  const assets = OWNABLE_TILES.reduce((sum, i) => {
    const { ownerId, level, mortgaged } = s.properties[i]
    if (ownerId !== playerId) return sum
    return sum + (mortgaged ? mortgageValue(i) : deedAt(i).price) + builtCost(i, level)
  }, playerById(s, playerId).cash)
  return s.debts.reduce((sum, { debtorId, creditorId, amount }) => {
    if (debtorId === playerId) return sum - amount
    return creditorId === playerId ? sum + amount : sum
  }, assets)
}

/**
 * First place first: the winner, then whoever is still in the game by assets (more cash ahead between equals),
 * then the bankrupt, the last one to go ahead of the others. Their places are final while the game goes on.
 */
export function getFinalRankings(s: GameState): Player[] {
  const lasted = ({ id, bankrupt }: Player) => (bankrupt ? s.eliminatedOrder.indexOf(id) : s.players.length)
  return s.players.toSorted(
    (a, b) =>
      Number(b.id === s.winnerId) - Number(a.id === s.winnerId) ||
      lasted(b) - lasted(a) ||
      netWorth(s, b.id) - netWorth(s, a.id) ||
      b.cash - a.cash,
  )
}

/** Rent an opponent would pay on this tile right now. */
export function getRent(s: GameState, index: number): number {
  const prop = s.properties[index]
  if (!prop.ownerId || prop.mortgaged || s.turn <= prop.blackoutUntil) return 0
  const deed = deedAt(index)
  const owned = setOf(index).filter((i) => s.properties[i].ownerId === prop.ownerId).length
  let rent: number
  if (deed.kind === 'STREET') {
    rent = deed.rents[prop.level] * (isMonopoly(s, index) ? 2 : 1)
  } else if (deed.kind === 'STATION') {
    rent = STATION_RENTS[owned - 1]
  } else {
    rent = UTILITY_RENTS[owned - 1] * (s.dice ? s.dice[0] + s.dice[1] : 7)
  }
  return s.turn <= prop.festivalUntil ? rent * 2 : rent
}

/** Whether the player may put the festival or blackout they drew on this tile. */
export function canTarget(
  s: GameState,
  playerId: string,
  choice: 'FESTIVAL' | 'BLACKOUT',
  index: number,
): boolean {
  const prop = s.properties[index]
  if (!prop?.ownerId || prop.mortgaged) return false
  return (prop.ownerId === playerId) === (choice === 'FESTIVAL')
}

// ---------- Validation ----------

const MANAGE: readonly Phase[] = ['ROLL', 'END_TURN']
const RAISE_CASH: readonly Phase[] = ['ROLL', 'ACTION', 'DEBT_RESOLUTION', 'END_TURN']

const PERMISSIONS: Record<
  GameAction['type'],
  { who: 'HOST' | 'ACTIVE' | 'ANYONE'; phases: readonly Phase[] }
> = {
  START_GAME: { who: 'HOST', phases: ['LOBBY'] },
  RESOLVE_AUCTION: { who: 'HOST', phases: ['AUCTION'] },
  PLACE_BID: { who: 'ANYONE', phases: ['AUCTION'] },
  PASS_BID: { who: 'ANYONE', phases: ['AUCTION'] },
  RESPOND_TRADE: { who: 'ANYONE', phases: MANAGE },
  COUNTER_TRADE: { who: 'ANYONE', phases: MANAGE },
  PROPOSE_TRADE: { who: 'ACTIVE', phases: MANAGE },
  ROLL_DICE: { who: 'ACTIVE', phases: ['ROLL'] },
  PAY_JAIL_FINE: { who: 'ACTIVE', phases: ['ROLL'] },
  USE_JAIL_CARD: { who: 'ACTIVE', phases: ['ROLL'] },
  FINISH_MOVE: { who: 'ACTIVE', phases: ['MOVING'] },
  BUY_PROPERTY: { who: 'ACTIVE', phases: ['ACTION'] },
  DECLINE_BUY: { who: 'ACTIVE', phases: ['ACTION'] },
  SKIP_UPGRADE: { who: 'ACTIVE', phases: ['ACTION'] },
  BUYOUT_PROPERTY: { who: 'ACTIVE', phases: ['ACTION'] },
  DECLINE_BUYOUT: { who: 'ACTIVE', phases: ['ACTION'] },
  APPLY_FESTIVAL: { who: 'ACTIVE', phases: ['ACTION'] },
  APPLY_BLACKOUT: { who: 'ACTIVE', phases: ['ACTION'] },
  BUILD_HOUSE: { who: 'ACTIVE', phases: ['ROLL', 'ACTION', 'END_TURN'] },
  UNMORTGAGE: { who: 'ACTIVE', phases: MANAGE },
  SELL_HOUSE: { who: 'ACTIVE', phases: RAISE_CASH },
  MORTGAGE: { who: 'ACTIVE', phases: RAISE_CASH },
  DECLARE_BANKRUPTCY: { who: 'ACTIVE', phases: ['DEBT_RESOLUTION'] },
  END_TURN: { who: 'ACTIVE', phases: ['END_TURN'] },
  // A walk is over within seconds, and every screen is in the middle of showing it.
  END_BY_TIMEOUT: { who: 'HOST', phases: ['ROLL', 'ACTION', 'AUCTION', 'DEBT_RESOLUTION', 'END_TURN'] },
}

const NO_CASH = 'Bạn không đủ tiền mặt.'
const TOO_MANY_OFFERS = `Lượt này đã ra giá đủ ${OFFERS_PER_TURN} lần, hẹn lượt sau nhé.`
export const NOT_A_STREET = 'Chỉ xây được nhà trên ô đất có màu.'

/**
 * Why the action is illegal right now, worded for the player, or null when it is legal.
 * Actions arrive from other people's browsers, so malformed payloads must be refused, never throw.
 */
export function getActionError(s: GameState, a: GameAction): string | null {
  const player = s.players.find((p) => p.id === a.playerId)
  if (!player) return 'Bạn không có trong ván này.'
  if (!Object.hasOwn(PERMISSIONS, a.type)) return 'Thao tác không hợp lệ.'
  // Anything can be in there, and '6' or [6] would find the same tile as 6.
  if ('tile' in a && !Number.isInteger(a.tile)) return 'Thao tác không hợp lệ.'
  if (a.type === 'RESPOND_TRADE' && typeof a.accept !== 'boolean') return 'Thao tác không hợp lệ.'
  const { who, phases } = PERMISSIONS[a.type]
  if (!phases.includes(s.phase)) return 'Chưa làm được việc này lúc này.'
  if (who === 'HOST' && player.id !== s.hostId) return 'Chỉ chủ phòng mới làm được việc này.'
  if (who === 'ACTIVE' && player.id !== activePlayerId(s)) return 'Chưa tới lượt bạn.'

  switch (a.type) {
    case 'START_GAME':
      return s.players.length >= 2 && s.players.length <= 4 ? null : 'Cần từ 2 đến 4 người chơi.'

    case 'PAY_JAIL_FINE':
      if (!player.inJail) return 'Bạn đâu có ở trong tù.'
      return player.cash >= JAIL_FINE ? null : NO_CASH
    case 'USE_JAIL_CARD':
      if (!player.inJail) return 'Bạn đâu có ở trong tù.'
      return player.jailCards.length > 0 ? null : 'Bạn không có Giấy Thoát Tù.'

    case 'BUY_PROPERTY': {
      if (s.choice !== 'BUY') return 'Không có ô đất nào đang chờ mua.'
      const { level = 0 }: { level?: number } = a
      if (!Number.isInteger(level) || level < 0) return 'Thao tác không hợp lệ.'
      if (level > EARLY_BUILD.length) return 'Lúc mua đất chỉ xây sẵn được tối đa Cấp 2.'
      if (level > 0 && deedAt(player.position).kind !== 'STREET') return NOT_A_STREET
      return player.cash >= purchasePrice(player.position, level) ? null : NO_CASH
    }
    case 'DECLINE_BUY':
      return s.choice === 'BUY' ? null : 'Không có ô đất nào đang chờ mua.'
    case 'SKIP_UPGRADE':
      return s.choice === 'UPGRADE' ? null : 'Không có ô đất nào đang chờ nâng cấp.'
    case 'BUYOUT_PROPERTY':
      if (s.choice !== 'BUYOUT') return 'Không có ô đất nào đang chờ mua lại.'
      return player.cash >= buyoutPrice(s, player.position) ? null : NO_CASH
    case 'DECLINE_BUYOUT':
      return s.choice === 'BUYOUT' ? null : 'Không có ô đất nào đang chờ mua lại.'

    case 'PLACE_BID': {
      const error = bidderError(s, player)
      if (error) return error
      if (!Number.isInteger(a.amount) || a.amount < s.auction!.highestBid + MIN_RAISE) {
        return `Phải trả cao hơn giá hiện tại ít nhất ${MIN_RAISE}k.`
      }
      return a.amount <= player.cash ? null : NO_CASH
    }
    case 'PASS_BID':
      return bidderError(s, player)
    case 'RESOLVE_AUCTION':
      return a.bidCount === s.auction!.bidCount ? null : 'Vừa có người nâng giá.'

    case 'SELL_HOUSE':
    case 'MORTGAGE':
      // Only a purchase may need more cash: upgrades and buyouts are only offered to who can pay for
      // them, and pawning the only possible target of a festival would leave that card unplayable.
      if (s.phase === 'ACTION' && s.choice !== 'BUY') return 'Hãy hoàn tất lựa chọn đang chờ trước đã.'
      return deedError(s, player, a.type, a.tile)
    case 'BUILD_HOUSE':
    case 'UNMORTGAGE':
      return deedError(s, player, a.type, a.tile)

    case 'APPLY_FESTIVAL':
    case 'APPLY_BLACKOUT': {
      const choice = a.type === 'APPLY_FESTIVAL' ? 'FESTIVAL' : 'BLACKOUT'
      if (s.choice !== choice) return 'Bạn chưa rút được thẻ này.'
      if (canTarget(s, player.id, choice, a.tile)) return null
      return choice === 'FESTIVAL'
        ? 'Hãy chọn một ô đất của bạn, chưa thế chấp.'
        : 'Hãy chọn một ô đất của đối thủ, chưa thế chấp.'
    }

    case 'PROPOSE_TRADE':
      if (s.trade) return 'Đang có một đề nghị chờ trả lời.'
      if (s.tradesThisTurn >= OFFERS_PER_TURN) return TOO_MANY_OFFERS
      return tradeError(s, player, a)
    case 'COUNTER_TRADE':
    case 'RESPOND_TRADE': {
      const { trade } = s
      if (!trade || trade.id !== a.tradeId) return 'Đề nghị này không còn nữa.'
      if (![trade.fromId, trade.toId].includes(player.id)) return 'Đề nghị này không gửi cho bạn.'
      const isAnswerer = player.id === tradeAnswererId(trade)
      if (a.type === 'COUNTER_TRADE') {
        if (!isAnswerer) return 'Phải chờ đối phương trả lời.'
        if (s.tradesThisTurn >= OFFERS_PER_TURN) return TOO_MANY_OFFERS
        return tradeError(s, player, { ...a, toId: player.id === trade.fromId ? trade.toId : trade.fromId })
      }
      if (!isAnswerer) return a.accept ? 'Phải chờ đối phương trả lời.' : null
      // Second lock behind applyAction withdrawing stale offers: both sides are checked in full again.
      return a.accept ? tradeError(s, playerById(s, trade.fromId), trade) : null
    }

    case 'DECLARE_BANKRUPTCY':
      return player.cash + raisableCash(s, player.id) < s.debts[0].amount
        ? null
        : 'Bạn vẫn đủ tài sản để trả nợ, hãy bán nhà hoặc thế chấp đất.'

    case 'END_BY_TIMEOUT':
      return s.rules.survivalMode ? 'Ván này chơi tới khi chỉ còn một người trụ lại.' : null

    case 'ROLL_DICE':
    case 'FINISH_MOVE':
    case 'END_TURN':
      return null
  }
}

function bidderError(s: GameState, player: Player): string | null {
  if (!s.auction!.bidderIds.includes(player.id)) return 'Bạn không còn tham gia phiên đấu giá này.'
  return s.auction!.highestBidderId === player.id ? 'Bạn đang giữ giá cao nhất.' : null
}

function deedError(
  s: GameState,
  player: Player,
  type: 'BUILD_HOUSE' | 'SELL_HOUSE' | 'MORTGAGE' | 'UNMORTGAGE',
  index: number,
): string | null {
  const prop = s.properties[index]
  if (prop?.ownerId !== player.id) return 'Ô này không phải của bạn.'
  if (type === 'UNMORTGAGE') {
    if (!prop.mortgaged) return 'Ô này không bị thế chấp.'
    return player.cash >= unmortgageCost(index) ? null : NO_CASH
  }

  if (type === 'MORTGAGE') {
    if (prop.mortgaged) return 'Ô này đã thế chấp rồi.'
    return prop.level === 0 ? null : 'Phải bán hết nhà trên ô này trước khi thế chấp.'
  }
  if (type === 'SELL_HOUSE') return prop.level > 0 ? null : 'Ô này không có nhà để bán.'

  const error = upgradeError(s, index)
  if (error) return error
  if (s.phase === 'ACTION') {
    if (index !== player.position) return 'Lúc này chỉ nâng cấp được ô bạn vừa dừng.'
  } else if (!isMonopoly(s, index)) {
    return 'Chưa đủ bộ màu thì chỉ nâng cấp được khi dừng ở ô này.'
  }
  return player.cash >= nextLevelCost(s, index) ? null : NO_CASH
}

/** A hotel protects its street from being taken over. */
export const canBuyOut = (s: GameState, index: number): boolean =>
  deedAt(index).kind === 'STREET' && !s.properties[index].mortgaged && s.properties[index].level < 3

/** Why no building on this tile can grow, wherever its owner stands and however rich they are. */
function upgradeError(s: GameState, index: number): string | null {
  const { level, mortgaged } = s.properties[index]
  if (deedAt(index).kind !== 'STREET') return NOT_A_STREET
  if (mortgaged) return 'Phải chuộc ô này trước khi xây.'
  if (level === 3) return 'Ô này đã có khách sạn.'
  return level < 2 || isMonopoly(s, index) ? null : 'Phải có đủ bộ màu mới xây được khách sạn.'
}

export const canUpgrade = (s: GameState, owner: Player, index: number): boolean =>
  !upgradeError(s, index) && owner.cash >= nextLevelCost(s, index)

function tradeError(
  s: GameState,
  from: Player,
  { toId, give, receive }: Pick<TradeOffer, 'toId' | 'give' | 'receive'>,
): string | null {
  const to = s.players.find((p) => p.id === toId)
  if (!to || to === from || to.bankrupt) return 'Không thể giao dịch với người này.'
  const error = tradeSideError(s, from, give) ?? tradeSideError(s, to, receive)
  if (error) return error
  const isEmpty = [give, receive].every((side) => side.cash + side.tiles.length + side.jailCards === 0)
  return isEmpty ? 'Đề nghị chưa có gì để trao đổi.' : null
}

/** Why this player cannot hand all of this over, or null. */
export function tradeSideError(s: GameState, owner: Player, side: TradeSide): string | null {
  if (
    !side ||
    ![side.cash, side.jailCards].every((n) => Number.isInteger(n) && n >= 0) ||
    !Array.isArray(side.tiles) ||
    new Set(side.tiles).size !== side.tiles.length
  ) {
    return 'Đề nghị giao dịch không hợp lệ.'
  }
  if (side.cash > owner.cash) return `${owner.name} không đủ tiền mặt.`
  if (side.jailCards > owner.jailCards.length) return `${owner.name} không đủ Giấy Thoát Tù.`
  for (const index of side.tiles) {
    if (!Number.isInteger(index) || s.properties[index]?.ownerId !== owner.id) {
      return `${owner.name} không sở hữu ô đất này.`
    }
    if (s.properties[index].mortgaged) return 'Phải chuộc đất đang thế chấp trước khi giao dịch.'
    // Of the whole color, so that nobody trades a hotel's monopoly away.
    if (setOf(index).some((i) => s.properties[i].ownerId === owner.id && s.properties[i].level > 0)) {
      return 'Phải bán hết nhà trong bộ màu trước khi giao dịch.'
    }
  }
  return null
}

/** What selling every house and pawning every deed would bring in. */
function raisableCash(s: GameState, playerId: string): number {
  return OWNABLE_TILES.reduce((sum, i) => {
    const prop = s.properties[i]
    if (prop.ownerId !== playerId) return sum
    return sum + buildingRefund(i, prop) + (prop.mortgaged ? 0 : mortgageValue(i))
  }, 0)
}

// ---------- State machine ----------
// What is exported from here on changes the state it is given. Only for adminActions.ts, on a copy of its own.

export const newProperty = (): PropertyState => ({
  ownerId: null,
  level: 0,
  mortgaged: false,
  festivalUntil: 0,
  blackoutUntil: 0,
})

export function createLobby(hostId: string, seats: Seat[], rules: HouseRules): GameState {
  return {
    phase: 'LOBBY',
    hostId,
    rules,
    players: seats.map((seat) => ({
      ...seat,
      cash: rules.startingCash,
      position: 0,
      inJail: false,
      jailTurns: 0,
      jailCards: [],
      bankrupt: false,
      eliminatedAtTurn: null,
    })),
    currentPlayerIndex: 0,
    turn: 1,
    dice: null,
    doublesCount: 0,
    canRoll: true,
    pendingSteps: null,
    choice: null,
    properties: Object.fromEntries(OWNABLE_TILES.map((i) => [i, newProperty()])),
    auction: null,
    debts: [],
    trade: null,
    tradesThisTurn: 0,
    decks: { CHANCE: [], FORTUNE: [] },
    lastCard: null,
    jackpot: 0,
    eliminatedOrder: [],
    winnerId: null,
    endReason: null,
    news: [],
    riggedDice: null,
  }
}

/** Pure state machine: returns the next state, or the very same object when the action is illegal. */
export function applyAction(state: GameState, action: GameAction, rng: Rng): GameState {
  if (getActionError(state, action)) return state
  const s = structuredClone(state)
  const player = playerById(s, action.playerId)
  s.news = []
  // Any other move by its proposer changes what an open offer is worth, so only answering keeps it.
  if (action.type !== 'RESPOND_TRADE' && action.type !== 'COUNTER_TRADE') s.trade = null

  switch (action.type) {
    case 'START_GAME':
      if (s.rules.speedMode) dealStreets(s, rng)
      tell(s, player, { kind: 'START' })
      break
    case 'ROLL_DICE':
      rollDice(s, player, rng)
      break
    case 'FINISH_MOVE':
      finishMove(s, player, rng)
      break

    case 'BUY_PROPERTY': {
      const { level = 0 } = action
      const [tile, amount] = [player.position, purchasePrice(player.position, level)]
      player.cash -= amount
      Object.assign(s.properties[tile], { ownerId: player.id, level })
      s.choice = null
      tell(s, player, { kind: 'BUY', tile, level, amount })
      break
    }
    case 'DECLINE_BUY':
      s.choice = null
      s.auction = {
        tile: player.position,
        highestBid: 0,
        highestBidderId: null,
        bidderIds: playersInGame(s).map((p) => p.id),
        bidCount: 0,
      }
      break
    case 'PLACE_BID': {
      const auction = s.auction!
      auction.highestBid = action.amount
      auction.highestBidderId = player.id
      auction.bidCount++
      closeAuctionIfDecided(s)
      break
    }
    case 'PASS_BID': {
      const auction = s.auction!
      auction.bidderIds = auction.bidderIds.filter((id) => id !== player.id)
      closeAuctionIfDecided(s)
      break
    }
    case 'RESOLVE_AUCTION':
      closeAuction(s)
      break

    case 'BUILD_HOUSE': {
      const amount = nextLevelCost(s, action.tile)
      player.cash -= amount
      const level = ++s.properties[action.tile].level as Level
      tell(s, player, { kind: 'BUILD', tile: action.tile, level, amount })
      // Whoever landed here may go on for as long as there is something to build and cash to pay for it.
      if (s.choice && !canUpgrade(s, player, action.tile)) s.choice = null
      break
    }
    case 'SKIP_UPGRADE':
    case 'DECLINE_BUYOUT':
      s.choice = null
      break
    case 'BUYOUT_PROPERTY': {
      const [tile, amount] = [player.position, buyoutPrice(s, player.position)]
      const owner = playerById(s, s.properties[tile].ownerId!)
      player.cash -= amount
      owner.cash += amount
      s.properties[tile].ownerId = player.id
      s.choice = null
      tell(s, player, { kind: 'BUYOUT', tile, toId: owner.id, amount })
      break
    }
    case 'SELL_HOUSE': {
      const prop = s.properties[action.tile]
      const amount = houseRefund(action.tile, prop.level)
      player.cash += amount
      const level = --prop.level as Level
      tell(s, player, { kind: 'SELL', tile: action.tile, level, amount })
      break
    }
    case 'MORTGAGE': {
      const { tile } = action
      const amount = mortgageValue(tile)
      player.cash += amount
      s.properties[tile].mortgaged = true
      tell(s, player, { kind: 'MORTGAGE', tile, amount })
      break
    }
    case 'UNMORTGAGE': {
      const { tile } = action
      const amount = unmortgageCost(tile)
      player.cash -= amount
      s.properties[tile].mortgaged = false
      tell(s, player, { kind: 'UNMORTGAGE', tile, amount })
      break
    }

    case 'PROPOSE_TRADE': {
      const { toId, give, receive } = action
      s.tradesThisTurn++
      s.trade = { id: `${s.turn}-${s.tradesThisTurn}`, fromId: player.id, toId, give, receive }
      break
    }
    case 'COUNTER_TRADE': {
      const { fromId, toId } = s.trade!
      const { give, receive } = tradeSidesOf({ ...s.trade!, give: action.give, receive: action.receive }, player.id)
      s.tradesThisTurn++
      s.trade = { id: `${s.turn}-${s.tradesThisTurn}`, fromId, toId, give, receive }
      if (player.id === toId) s.trade.isCounter = true
      break
    }
    case 'RESPOND_TRADE': {
      const { fromId, toId, give, receive } = s.trade!
      if (action.accept) {
        handOver(s, playerById(s, fromId), playerById(s, toId), give)
        handOver(s, playerById(s, toId), playerById(s, fromId), receive)
        tell(s, playerById(s, fromId), { kind: 'TRADE', toId })
      }
      s.trade = null
      break
    }

    case 'PAY_JAIL_FINE':
      owe(s, player.id, null, JAIL_FINE)
      releaseFromJail(s, player)
      break
    case 'USE_JAIL_CARD':
      player.jailCards.pop()
      releaseFromJail(s, player)
      break

    // Both last through that many full turns of everyone, the current player included.
    case 'APPLY_FESTIVAL':
      s.properties[action.tile].festivalUntil = s.turn + FESTIVAL_ROUNDS * playersInGame(s).length
      s.choice = null
      tell(s, player, { kind: 'FESTIVAL', tile: action.tile })
      break
    case 'APPLY_BLACKOUT':
      s.properties[action.tile].blackoutUntil = s.turn + BLACKOUT_ROUNDS * playersInGame(s).length
      s.choice = null
      tell(s, player, { kind: 'BLACKOUT', tile: action.tile })
      break

    case 'DECLARE_BANKRUPTCY':
      goBankrupt(s, player)
      break
    case 'END_TURN':
      nextTurn(s)
      break
    case 'END_BY_TIMEOUT':
      endGame(s, getFinalRankings(s)[0], 'TIME_UP')
      break
  }
  announceMonopolies(state, s)
  settle(s)
  return s
}

type Unsigned<T> = T extends unknown ? Omit<T, 'playerId'> : never

export function tell(s: GameState, { id }: Player, event: Unsigned<GameEvent>): void {
  s.news.push({ playerId: id, ...event } as GameEvent)
}

/** Colors that have come into one hand, whether bought, traded or taken over. */
export function announceMonopolies(before: GameState, s: GameState): void {
  for (const i of OWNABLE_TILES) {
    const deed = deedAt(i)
    const { ownerId } = s.properties[i]
    if (deed.kind !== 'STREET' || setOf(i)[0] !== i || !isMonopoly(s, i)) continue
    if (isMonopoly(before, i) && before.properties[i].ownerId === ownerId) continue
    tell(s, playerById(s, ownerId!), { kind: 'MONOPOLY', group: deed.group })
  }
}

function endGame(s: GameState, { id }: Player, endReason: EndReason): void {
  Object.assign(s, { winnerId: id, endReason, pendingSteps: null, auction: null, choice: null, trade: null })
}

/** Looks for a winner, pays every debt that can be paid, then derives the phase from what the game is waiting for. */
export function settle(s: GameState): void {
  // From the player on turn onwards, because a trade can give both sides their last color at once.
  const order = [...s.players.slice(s.currentPlayerIndex), ...s.players.slice(0, s.currentPlayerIndex)]
  const collector = order.find(({ id }) => completeColors(s, id).length >= WINNING_COLORS)
  if (collector && !s.winnerId && !s.rules.survivalMode) endGame(s, collector, 'TRIPLE_MONOPOLY')
  if (s.winnerId) {
    s.phase = 'GAME_OVER'
    return
  }
  while (s.debts.length > 0) {
    const { debtorId, creditorId, amount } = s.debts[0]
    const debtor = playerById(s, debtorId)
    if (debtor.cash < amount) {
      s.phase = 'DEBT_RESOLUTION'
      return
    }
    debtor.cash -= amount
    if (creditorId) playerById(s, creditorId).cash += amount
    else payBank(s, amount)
    s.debts.shift()
  }
  if (s.pendingSteps !== null) s.phase = 'MOVING'
  else if (s.auction) s.phase = 'AUCTION'
  else if (s.choice) s.phase = 'ACTION'
  else s.phase = s.canRoll ? 'ROLL' : 'END_TURN'
}

function owe(s: GameState, debtorId: string, creditorId: string | null, amount: number): void {
  s.debts.push({ debtorId, creditorId, amount })
}

/** Only taxes, fines and card costs come through here; purchases never feed the jackpot. */
function payBank(s: GameState, amount: number): void {
  if (s.rules.freeParkingJackpot) s.jackpot += amount
}

function takeRandom<T>(list: T[], rng: Rng): T {
  return list.splice(Math.floor(rng() * list.length), 1)[0]
}

function dealStreets(s: GameState, rng: Rng): void {
  const streets = OWNABLE_TILES.filter((i) => deedAt(i).kind === 'STREET')
  for (const { id } of [...s.players, ...s.players]) {
    s.properties[takeRandom(streets, rng)].ownerId = id
  }
}

export const isRoll = (dice: unknown): dice is [number, number] =>
  Array.isArray(dice) && dice.length === 2 && dice.every((die) => [1, 2, 3, 4, 5, 6].includes(die))

/** What the host has rigged this roll to show, if anything. Used up by it, unless it is meant to last. */
function takeRiggedDice(s: GameState): [number, number] | null {
  const { riggedDice, riggedDiceLock, riggedRolls = 1 } = s
  if (!riggedDice) return null
  if (!riggedDiceLock) Object.assign(s, { riggedDice: riggedRolls > 1 ? riggedDice : null, riggedRolls: riggedRolls - 1 })
  return isRoll(riggedDice) ? riggedDice : null
}

function rollDice(s: GameState, player: Player, rng: Rng): void {
  const die = () => 1 + Math.floor(rng() * 6)
  const dice = takeRiggedDice(s) ?? ([die(), die()] satisfies [number, number])
  const isDouble = dice[0] === dice[1]
  s.dice = dice
  s.lastCard = null
  s.canRoll = false
  tell(s, player, { kind: 'ROLL', dice })

  if (player.inJail) {
    // A double opens the cell but, unlike a normal one, does not earn another roll.
    if (!isDouble) {
      player.jailTurns++
      if (player.jailTurns < MAX_JAIL_TURNS) return
      owe(s, player.id, null, JAIL_FINE)
    }
    releaseFromJail(s, player)
  } else if (isDouble) {
    s.doublesCount++
    if (s.doublesCount === 3) return sendToJail(s, player)
    s.canRoll = true
  }
  s.pendingSteps = dice[0] + dice[1]
}

export function finishMove(s: GameState, player: Player, rng: Rng): void {
  const target = player.position + s.pendingSteps!
  s.pendingSteps = null
  player.position = (target + BOARD.length) % BOARD.length
  if (target >= BOARD.length) {
    const amount = player.position === 0 && s.rules.doubleGoBonus ? GO_BONUS * 2 : GO_BONUS
    player.cash += amount
    tell(s, player, { kind: 'GO', amount })
  }

  const tile = BOARD[player.position]
  switch (tile.kind) {
    case 'STREET':
    case 'STATION':
    case 'UTILITY': {
      const index = player.position
      const { ownerId } = s.properties[index]
      if (!ownerId) s.choice = 'BUY'
      else if (ownerId === player.id) s.choice = canUpgrade(s, player, index) ? 'UPGRADE' : null
      else {
        const rent = getRent(s, index)
        owe(s, player.id, ownerId, rent)
        if (rent > 0) tell(s, player, { kind: 'RENT', tile: index, toId: ownerId, amount: rent })
        // Only for who can pay the rent at once and still has enough left.
        if (canBuyOut(s, index) && player.cash - rent >= buyoutPrice(s, index)) s.choice = 'BUYOUT'
      }
      break
    }
    case 'TAX':
      owe(s, player.id, null, tile.amount)
      tell(s, player, { kind: 'TAX', tile: player.position, amount: tile.amount })
      break
    case 'CHANCE':
    case 'FORTUNE':
      drawCard(s, player, tile.kind, rng)
      break
    case 'FREE_PARKING':
      if (s.jackpot > 0) tell(s, player, { kind: 'JACKPOT', amount: s.jackpot })
      player.cash += s.jackpot
      s.jackpot = 0
      break
    case 'GO_TO_JAIL':
      sendToJail(s, player)
      break
  }
}

function drawCard(s: GameState, player: Player, deck: DeckKind, rng: Rng): void {
  if (s.decks[deck].length === 0) {
    const held = s.players.flatMap((p) => p.jailCards)
    s.decks[deck] = CARDS.filter((c) => c.deck === deck && !held.includes(c.id)).map((c) => c.id)
  }
  playCard(s, player, takeRandom(s.decks[deck], rng))
}

export function playCard(s: GameState, player: Player, cardId: string): void {
  s.lastCard = { playerId: player.id, cardId }
  const news = { kind: 'CARD', playerId: player.id, cardId, amount: 0 } satisfies GameEvent
  s.news.push(news)

  const { effect } = cardById(cardId)
  switch (effect.kind) {
    case 'MONEY':
      news.amount = effect.amount
      if (effect.amount > 0) player.cash += effect.amount
      else owe(s, player.id, null, -effect.amount)
      break
    case 'MONEY_EACH':
      for (const { id } of playersInGame(s)) {
        if (id === player.id) continue
        news.amount += effect.amount
        if (effect.amount > 0) owe(s, id, player.id, effect.amount)
        else owe(s, player.id, id, -effect.amount)
      }
      break
    case 'REPAIR': {
      let cost = 0
      for (const i of OWNABLE_TILES) {
        const { ownerId, level } = s.properties[i]
        if (ownerId === player.id && level > 0) cost += level === 3 ? effect.perHotel : effect.perHouse
      }
      news.amount -= cost // not -0 where there is nothing to repair, which JSON turns into 0
      owe(s, player.id, null, cost)
      break
    }
    case 'MOVE_TO':
      s.pendingSteps = (effect.tile - player.position + BOARD.length) % BOARD.length
      break
    case 'MOVE_BY':
      s.pendingSteps = effect.steps
      break
    case 'MOVE_NEAREST': {
      let steps = 1
      while (BOARD[(player.position + steps) % BOARD.length].kind !== effect.tileKind) steps++
      s.pendingSteps = steps
      break
    }
    case 'GO_TO_JAIL':
      sendToJail(s, player)
      break
    case 'JAIL_FREE':
      player.jailCards.push(cardId)
      break
    case 'FESTIVAL':
    case 'BLACKOUT': {
      const { kind } = effect
      if (OWNABLE_TILES.some((i) => canTarget(s, player.id, kind, i))) s.choice = kind
      break
    }
  }
}

export function sendToJail(s: GameState, player: Player): void {
  player.position = JAIL_TILE
  player.inJail = true
  s.canRoll = false
  tell(s, player, { kind: 'JAIL' })
}

export function releaseFromJail(s: GameState, player: Player): void {
  Object.assign(player, { inJail: false, jailTurns: 0 })
  tell(s, player, { kind: 'FREED' })
}

function closeAuctionIfDecided(s: GameState): void {
  const { bidderIds, highestBidderId } = s.auction!
  if (bidderIds.every((id) => id === highestBidderId)) closeAuction(s)
}

function closeAuction(s: GameState): void {
  const { tile, highestBid, highestBidderId } = s.auction!
  if (highestBidderId) {
    const buyer = playerById(s, highestBidderId)
    buyer.cash -= highestBid
    s.properties[tile].ownerId = highestBidderId
    tell(s, buyer, { kind: 'BUY', tile, level: 0, amount: highestBid })
  } else {
    tell(s, s.players[s.currentPlayerIndex], { kind: 'UNSOLD', tile })
  }
  s.auction = null
}

function handOver(s: GameState, from: Player, to: Player, side: TradeSide): void {
  from.cash -= side.cash
  to.cash += side.cash
  to.jailCards.push(...from.jailCards.splice(0, side.jailCards))
  for (const i of side.tiles) s.properties[i].ownerId = to.id
}

export function goBankrupt(s: GameState, player: Player): void {
  const { creditorId } = s.debts[0]
  let cash = player.cash
  for (const i of OWNABLE_TILES) {
    const prop = s.properties[i]
    if (prop.ownerId !== player.id) continue
    cash += buildingRefund(i, prop)
    if (creditorId) Object.assign(prop, { ownerId: creditorId, level: 0 })
    else s.properties[i] = newProperty()
  }
  if (creditorId) {
    const creditor = playerById(s, creditorId)
    creditor.cash += cash
    creditor.jailCards.push(...player.jailCards)
  } else {
    payBank(s, cash)
  }
  Object.assign(player, { cash: 0, jailCards: [], bankrupt: true, eliminatedAtTurn: s.turn, inJail: false, jailTurns: 0 })
  s.eliminatedOrder.push(player.id)
  tell(s, player, { kind: 'BANKRUPT' })

  s.debts = s.debts.filter((d) => d.debtorId !== player.id && d.creditorId !== player.id)
  const survivors = playersInGame(s)
  if (survivors.length === 1) endGame(s, survivors[0], 'BANKRUPTCY')
  // The debtor may be someone else (a birthday card), in which case the current turn simply goes on.
  else if (s.players[s.currentPlayerIndex] === player) nextTurn(s)
}

export function nextTurn(s: GameState): void {
  do {
    s.currentPlayerIndex = (s.currentPlayerIndex + 1) % s.players.length
  } while (s.players[s.currentPlayerIndex].bankrupt)
  s.turn++
  s.canRoll = true
  s.doublesCount = 0
  s.pendingSteps = null
  s.choice = null
  s.tradesThisTurn = 0
}
