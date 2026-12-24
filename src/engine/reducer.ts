import { BOARD, deedAt, JAIL_TILE, OWNABLE_TILES, setOf, STATION_RENTS, UTILITY_RENTS } from './boardData'
import { cardById, CARDS } from './cardsData'
import type {
  DeckKind,
  GameAction,
  GameState,
  HouseRules,
  Phase,
  Player,
  PropertyState,
  Rng,
  Seat,
  TradeOffer,
  TradeSide,
} from './types'

const START_CASH = 15000
const GO_BONUS = 2000
export const JAIL_FINE = 500
export const MIN_RAISE = 50
/** `PropertyState.houses` value that means a hotel. */
const HOTEL = 5
const MAX_JAIL_TURNS = 3
const FESTIVAL_ROUNDS = 3
const BLACKOUT_ROUNDS = 1

// ---------- Queries (also used by the bots and the UI) ----------

export const mortgageValue = (index: number): number => deedAt(index).price / 2

export const unmortgageCost = (index: number): number => (deedAt(index).price * 55) / 100

const houseRefund = (index: number): number => {
  const deed = deedAt(index)
  return deed.kind === 'STREET' ? deed.houseCost / 2 : 0
}

const playerById = (s: GameState, id: string): Player => s.players.find((p) => p.id === id)!

const playersInGame = (s: GameState): Player[] => s.players.filter((p) => !p.bankrupt)

/** Who has to act next outside of auctions: the first debtor, otherwise whoever's turn it is. */
export const activePlayerId = (s: GameState): string =>
  s.debts[0]?.debtorId ?? s.players[s.currentPlayerIndex].id

/** Rent an opponent would pay on this tile right now. */
export function getRent(s: GameState, index: number): number {
  const prop = s.properties[index]
  if (!prop.ownerId || prop.mortgaged || s.turn <= prop.blackoutUntil) return 0
  const deed = deedAt(index)
  const set = setOf(index)
  const owned = set.filter((i) => s.properties[i].ownerId === prop.ownerId).length
  let rent: number
  if (deed.kind === 'STREET') {
    rent = deed.rents[prop.houses] * (prop.houses === 0 && owned === set.length ? 2 : 1)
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
  PROPOSE_TRADE: { who: 'ACTIVE', phases: MANAGE },
  ROLL_DICE: { who: 'ACTIVE', phases: ['ROLL'] },
  PAY_JAIL_FINE: { who: 'ACTIVE', phases: ['ROLL'] },
  USE_JAIL_CARD: { who: 'ACTIVE', phases: ['ROLL'] },
  FINISH_MOVE: { who: 'ACTIVE', phases: ['MOVING'] },
  BUY_PROPERTY: { who: 'ACTIVE', phases: ['ACTION'] },
  DECLINE_BUY: { who: 'ACTIVE', phases: ['ACTION'] },
  APPLY_FESTIVAL: { who: 'ACTIVE', phases: ['ACTION'] },
  APPLY_BLACKOUT: { who: 'ACTIVE', phases: ['ACTION'] },
  BUILD_HOUSE: { who: 'ACTIVE', phases: MANAGE },
  UNMORTGAGE: { who: 'ACTIVE', phases: MANAGE },
  SELL_HOUSE: { who: 'ACTIVE', phases: RAISE_CASH },
  MORTGAGE: { who: 'ACTIVE', phases: RAISE_CASH },
  DECLARE_BANKRUPTCY: { who: 'ACTIVE', phases: ['DEBT_RESOLUTION'] },
  END_TURN: { who: 'ACTIVE', phases: ['END_TURN'] },
}

const NO_CASH = 'Bạn không đủ tiền mặt.'

/**
 * Why the action is illegal right now, worded for the player, or null when it is legal.
 * Actions arrive from other people's browsers, so malformed payloads must be refused, never throw.
 */
export function getActionError(s: GameState, a: GameAction): string | null {
  const player = s.players.find((p) => p.id === a.playerId)
  if (!player) return 'Bạn không có trong ván này.'
  if (!Object.hasOwn(PERMISSIONS, a.type)) return 'Thao tác không hợp lệ.'
  const { who, phases } = PERMISSIONS[a.type]
  if (!phases.includes(s.phase)) return 'Chưa làm được việc này lúc này.'
  if (who === 'HOST' && player.id !== s.hostId) return 'Chỉ chủ phòng mới làm được việc này.'
  if (who === 'ACTIVE' && player.id !== activePlayerId(s)) return 'Chưa tới lượt bạn.'

  switch (a.type) {
    case 'START_GAME':
      return s.players.length >= 2 && s.players.length <= 6 ? null : 'Cần từ 2 đến 6 người chơi.'

    case 'PAY_JAIL_FINE':
      if (!player.inJail) return 'Bạn đâu có ở trong tù.'
      return player.cash >= JAIL_FINE ? null : NO_CASH
    case 'USE_JAIL_CARD':
      if (!player.inJail) return 'Bạn đâu có ở trong tù.'
      return player.jailCards.length > 0 ? null : 'Bạn không có thẻ Miễn Tù.'

    case 'BUY_PROPERTY':
      if (s.choice !== 'BUY') return 'Không có ô đất nào đang chờ mua.'
      return player.cash >= deedAt(player.position).price ? null : NO_CASH
    case 'DECLINE_BUY':
      return s.choice === 'BUY' ? null : 'Không có ô đất nào đang chờ mua.'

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
      // Pawning the only possible target of a festival or blackout would leave that card unplayable.
      if (s.phase === 'ACTION' && s.choice !== 'BUY') return 'Hãy chọn ô đất cho thẻ vừa rút trước đã.'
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
      return tradeError(s, player, a)
    case 'RESPOND_TRADE': {
      const { trade } = s
      if (!trade || trade.id !== a.tradeId) return 'Đề nghị này không còn nữa.'
      if (player.id === trade.fromId) return a.accept ? 'Phải chờ đối phương trả lời.' : null
      if (player.id !== trade.toId) return 'Đề nghị này không gửi cho bạn.'
      // Second lock behind applyAction withdrawing stale offers: both sides are checked in full again.
      return a.accept ? tradeError(s, playerById(s, trade.fromId), trade) : null
    }

    case 'DECLARE_BANKRUPTCY':
      return player.cash + raisableCash(s, player.id) < s.debts[0].amount
        ? null
        : 'Bạn vẫn đủ tài sản để trả nợ, hãy bán nhà hoặc thế chấp đất.'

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

  const set = setOf(index).map((i) => s.properties[i])
  const houses = set.map((p) => p.houses)
  if (type === 'MORTGAGE') {
    if (prop.mortgaged) return 'Ô này đã thế chấp rồi.'
    return Math.max(...houses) === 0 ? null : 'Phải bán hết nhà trong bộ màu trước khi thế chấp.'
  }
  if (type === 'SELL_HOUSE') {
    if (prop.houses === 0) return 'Ô này không có nhà để bán.'
    return prop.houses === Math.max(...houses) ? null : 'Phải bán nhà đồng đều trong bộ màu.'
  }

  const deed = deedAt(index)
  if (deed.kind !== 'STREET') return 'Chỉ xây được nhà trên ô đất có màu.'
  if (set.some((p) => p.ownerId !== player.id)) return 'Cần sở hữu đủ bộ màu mới được xây nhà.'
  if (set.some((p) => p.mortgaged)) return 'Phải chuộc hết đất trong bộ màu trước khi xây.'
  if (prop.houses === HOTEL) return 'Ô này đã có khách sạn.'
  if (prop.houses > Math.min(...houses)) return 'Phải xây nhà đồng đều trong bộ màu.'
  return player.cash >= deed.houseCost ? null : NO_CASH
}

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

function tradeSideError(s: GameState, owner: Player, side: TradeSide): string | null {
  if (
    !side ||
    ![side.cash, side.jailCards].every((n) => Number.isInteger(n) && n >= 0) ||
    !Array.isArray(side.tiles) ||
    new Set(side.tiles).size !== side.tiles.length
  ) {
    return 'Đề nghị giao dịch không hợp lệ.'
  }
  if (side.cash > owner.cash) return `${owner.name} không đủ tiền mặt.`
  if (side.jailCards > owner.jailCards.length) return `${owner.name} không đủ thẻ Miễn Tù.`
  for (const index of side.tiles) {
    if (!Number.isInteger(index) || s.properties[index]?.ownerId !== owner.id) {
      return `${owner.name} không sở hữu ô đất này.`
    }
    if (s.properties[index].mortgaged) return 'Phải chuộc đất đang thế chấp trước khi giao dịch.'
    if (setOf(index).some((i) => s.properties[i].houses > 0)) {
      return 'Phải bán hết nhà trong bộ màu trước khi giao dịch.'
    }
  }
  return null
}

/** What selling every house and pawning every deed would bring in. */
function raisableCash(s: GameState, playerId: string): number {
  return OWNABLE_TILES.reduce((sum, i) => {
    const { ownerId, houses, mortgaged } = s.properties[i]
    if (ownerId !== playerId) return sum
    return sum + houses * houseRefund(i) + (mortgaged ? 0 : mortgageValue(i))
  }, 0)
}

// ---------- State machine ----------

const newProperty = (): PropertyState => ({
  ownerId: null,
  houses: 0,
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
      cash: START_CASH,
      position: 0,
      inJail: false,
      jailTurns: 0,
      jailCards: [],
      bankrupt: false,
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
    winnerId: null,
  }
}

/** Pure state machine: returns the next state, or the very same object when the action is illegal. */
export function applyAction(state: GameState, action: GameAction, rng: Rng): GameState {
  if (getActionError(state, action)) return state
  const s = structuredClone(state)
  const player = playerById(s, action.playerId)
  // Any other move by its proposer changes what an open offer is worth, so only answering keeps it.
  if (action.type !== 'RESPOND_TRADE') s.trade = null

  switch (action.type) {
    case 'START_GAME':
      if (s.rules.speedMode) dealStreets(s, rng)
      break
    case 'ROLL_DICE':
      rollDice(s, player, rng)
      break
    case 'FINISH_MOVE':
      finishMove(s, player, rng)
      break

    case 'BUY_PROPERTY':
      player.cash -= deedAt(player.position).price
      s.properties[player.position].ownerId = player.id
      s.choice = null
      break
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

    case 'BUILD_HOUSE':
      player.cash -= houseRefund(action.tile) * 2
      s.properties[action.tile].houses++
      break
    case 'SELL_HOUSE':
      player.cash += houseRefund(action.tile)
      s.properties[action.tile].houses--
      break
    case 'MORTGAGE':
      player.cash += mortgageValue(action.tile)
      s.properties[action.tile].mortgaged = true
      break
    case 'UNMORTGAGE':
      player.cash -= unmortgageCost(action.tile)
      s.properties[action.tile].mortgaged = false
      break

    case 'PROPOSE_TRADE': {
      const { toId, give, receive } = action
      s.tradesThisTurn++
      s.trade = { id: `${s.turn}-${s.tradesThisTurn}`, fromId: player.id, toId, give, receive }
      break
    }
    case 'RESPOND_TRADE': {
      const { fromId, toId, give, receive } = s.trade!
      if (action.accept) {
        handOver(s, playerById(s, fromId), playerById(s, toId), give)
        handOver(s, playerById(s, toId), playerById(s, fromId), receive)
      }
      s.trade = null
      break
    }

    case 'PAY_JAIL_FINE':
      owe(s, player.id, null, JAIL_FINE)
      releaseFromJail(player)
      break
    case 'USE_JAIL_CARD':
      player.jailCards.pop()
      releaseFromJail(player)
      break

    // Both last through that many full turns of everyone, the current player included.
    case 'APPLY_FESTIVAL':
      s.properties[action.tile].festivalUntil = s.turn + FESTIVAL_ROUNDS * playersInGame(s).length
      s.choice = null
      break
    case 'APPLY_BLACKOUT':
      s.properties[action.tile].blackoutUntil = s.turn + BLACKOUT_ROUNDS * playersInGame(s).length
      s.choice = null
      break

    case 'DECLARE_BANKRUPTCY':
      goBankrupt(s, player)
      break
    case 'END_TURN':
      nextTurn(s)
      break
  }
  settle(s)
  return s
}

/** Pays every debt that can be paid, then derives the phase from what the game is waiting for. */
function settle(s: GameState): void {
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
  if (s.winnerId) s.phase = 'GAME_OVER'
  else if (s.pendingSteps !== null) s.phase = 'MOVING'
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

function rollDice(s: GameState, player: Player, rng: Rng): void {
  const die = () => 1 + Math.floor(rng() * 6)
  const dice: [number, number] = [die(), die()]
  const isDouble = dice[0] === dice[1]
  s.dice = dice
  s.lastCard = null
  s.canRoll = false

  if (player.inJail) {
    // A double opens the cell but, unlike a normal one, does not earn another roll.
    if (!isDouble) {
      player.jailTurns++
      if (player.jailTurns < MAX_JAIL_TURNS) return
      owe(s, player.id, null, JAIL_FINE)
    }
    releaseFromJail(player)
  } else if (isDouble) {
    s.doublesCount++
    if (s.doublesCount === 3) return sendToJail(s, player)
    s.canRoll = true
  }
  s.pendingSteps = dice[0] + dice[1]
}

function finishMove(s: GameState, player: Player, rng: Rng): void {
  const target = player.position + s.pendingSteps!
  s.pendingSteps = null
  player.position = (target + BOARD.length) % BOARD.length
  if (target >= BOARD.length) {
    player.cash += player.position === 0 && s.rules.doubleGoBonus ? GO_BONUS * 2 : GO_BONUS
  }

  const tile = BOARD[player.position]
  switch (tile.kind) {
    case 'STREET':
    case 'STATION':
    case 'UTILITY': {
      const { ownerId } = s.properties[player.position]
      if (!ownerId) s.choice = 'BUY'
      else if (ownerId !== player.id) owe(s, player.id, ownerId, getRent(s, player.position))
      break
    }
    case 'TAX':
      owe(s, player.id, null, tile.amount)
      break
    case 'CHANCE':
    case 'FORTUNE':
      drawCard(s, player, tile.kind, rng)
      break
    case 'FREE_PARKING':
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
  const cardId = takeRandom(s.decks[deck], rng)
  s.lastCard = { playerId: player.id, cardId }

  const { effect } = cardById(cardId)
  switch (effect.kind) {
    case 'MONEY':
      if (effect.amount > 0) player.cash += effect.amount
      else owe(s, player.id, null, -effect.amount)
      break
    case 'MONEY_EACH':
      for (const { id } of playersInGame(s)) {
        if (id === player.id) continue
        if (effect.amount > 0) owe(s, id, player.id, effect.amount)
        else owe(s, player.id, id, -effect.amount)
      }
      break
    case 'REPAIR': {
      let cost = 0
      for (const i of OWNABLE_TILES) {
        const { ownerId, houses } = s.properties[i]
        if (ownerId === player.id) cost += houses === HOTEL ? effect.perHotel : houses * effect.perHouse
      }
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

function sendToJail(s: GameState, player: Player): void {
  player.position = JAIL_TILE
  player.inJail = true
  s.canRoll = false
}

function releaseFromJail(player: Player): void {
  player.inJail = false
  player.jailTurns = 0
}

function closeAuctionIfDecided(s: GameState): void {
  const { bidderIds, highestBidderId } = s.auction!
  if (bidderIds.every((id) => id === highestBidderId)) closeAuction(s)
}

function closeAuction(s: GameState): void {
  const { tile, highestBid, highestBidderId } = s.auction!
  if (highestBidderId) {
    playerById(s, highestBidderId).cash -= highestBid
    s.properties[tile].ownerId = highestBidderId
  }
  s.auction = null
}

function handOver(s: GameState, from: Player, to: Player, side: TradeSide): void {
  from.cash -= side.cash
  to.cash += side.cash
  to.jailCards.push(...from.jailCards.splice(0, side.jailCards))
  for (const i of side.tiles) s.properties[i].ownerId = to.id
}

function goBankrupt(s: GameState, player: Player): void {
  const { creditorId } = s.debts[0]
  let cash = player.cash
  for (const i of OWNABLE_TILES) {
    const prop = s.properties[i]
    if (prop.ownerId !== player.id) continue
    cash += prop.houses * houseRefund(i)
    if (creditorId) Object.assign(prop, { ownerId: creditorId, houses: 0 })
    else s.properties[i] = newProperty()
  }
  if (creditorId) {
    const creditor = playerById(s, creditorId)
    creditor.cash += cash
    creditor.jailCards.push(...player.jailCards)
  } else {
    payBank(s, cash)
  }
  Object.assign(player, { cash: 0, jailCards: [], bankrupt: true })
  releaseFromJail(player)

  s.debts = s.debts.filter((d) => d.debtorId !== player.id && d.creditorId !== player.id)
  const survivors = playersInGame(s)
  if (survivors.length === 1) s.winnerId = survivors[0].id
  // The debtor may be someone else (a birthday card), in which case the current turn simply goes on.
  else if (s.players[s.currentPlayerIndex] === player) nextTurn(s)
}

function nextTurn(s: GameState): void {
  do {
    s.currentPlayerIndex = (s.currentPlayerIndex + 1) % s.players.length
  } while (s.players[s.currentPlayerIndex].bankrupt)
  s.turn++
  s.canRoll = true
  s.doublesCount = 0
  s.pendingSteps = null
  s.tradesThisTurn = 0
}
