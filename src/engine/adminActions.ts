import { BOARD, deedAt, JAIL_TILE, OWNABLE_TILES } from './boardData'
import { cardById, CARDS } from './cardsData'
import {
  announceMonopolies,
  BLACKOUT_ROUNDS,
  buyoutPrice,
  canBuyOut,
  canTarget,
  canUpgrade,
  FESTIVAL_ROUNDS,
  finishMove,
  goBankrupt,
  isRoll,
  newProperty,
  nextTurn,
  NOT_A_STREET,
  playCard,
  playerById,
  playersInGame,
  releaseFromJail,
  sendToJail,
  settle,
  tell,
} from './reducer'
import type { AdminAction, ColorGroup, GameState, Level, Player, PropertyState, Rng } from './types'

// What the host can do to a running game from the dashboard, to try things out. It bends the rules of
// the game, but never its shape: whatever comes out is a state that `applyAction` can go on from.

/** A billion đồng. More than that no longer fits onto the cards of the players. */
export const MAX_CASH = 1_000_000

const streetsOf = (groups: readonly ColorGroup[]): number[] =>
  OWNABLE_TILES.filter((i) => {
    const deed = deedAt(i)
    return deed.kind === 'STREET' && groups.includes(deed.group)
  })

/** Why it cannot be done right now, worded for the host, or null when it can. */
export function getAdminError(s: GameState, a: AdminAction): string | null {
  if (s.phase === 'LOBBY') return 'Ván chưa bắt đầu nên chưa chỉnh được.'
  if (s.phase === 'GAME_OVER' && a.type !== 'ADMIN_LOAD_STATE') {
    return 'Ván đã kết thúc. Nạp một thế cờ hoặc mở ván mới để thử tiếp.'
  }
  const targetId = 'playerId' in a ? a.playerId : a.type === 'ADMIN_FORCE_NEXT_TURN' ? a.targetPlayerId : undefined
  const target = s.players.find((p) => p.id === targetId)
  if (targetId !== undefined) {
    if (!target) return 'Không có người chơi này trong ván.'
    if (target.bankrupt) return `${target.name} đã phá sản.`
  }

  switch (a.type) {
    case 'ADMIN_RIG_DICE':
      return a.dice === null || isRoll(a.dice) ? null : 'Mỗi viên xúc xắc chỉ có mặt từ 1 đến 6.'
    case 'ADMIN_SET_CASH':
      return isInt(newCash(target!, a), 0, MAX_CASH) ? null : 'Số tiền phải là số nguyên, tối đa 1.000.000 nghìn đồng.'
    case 'ADMIN_TELEPORT':
      return isInt(a.tileId, 0, BOARD.length - 1) ? null : 'Không có ô này trên bàn cờ.'
    case 'ADMIN_SET_PROPERTY': {
      const prop = s.properties[a.tileId]
      if (!prop) return 'Ô này không mua bán được.'
      const { ownerId = prop.ownerId, level = 0 } = a
      if (ownerId && !playersInGame(s).some(({ id }) => id === ownerId)) return 'Người này không còn trong ván.'
      if (level > 0 && deedAt(a.tileId).kind !== 'STREET') return NOT_A_STREET
      const isMarked = level > 0 || a.mortgaged || a.festival || a.blackout
      return isMarked && !ownerId ? 'Ô này chưa có chủ. Hãy chọn chủ trước.' : null
    }
    case 'ADMIN_SET_JAIL': {
      const { getOutOfJailCards: count = 0 } = a
      return isInt(count, 0, 9) ? null : 'Mỗi người chỉ giữ được tối đa 9 Giấy Thoát Tù.'
    }
    case 'ADMIN_TRIGGER_CARD':
      if (cardById(a.cardId)?.deck !== a.deck) return 'Không có lá này trong bộ bài.'
      return s.players.some(({ jailCards }) => jailCards.includes(a.cardId)) ? 'Lá này đang có người giữ.' : null
    case 'ADMIN_FORCE_DEBT':
      return isInt(a.amount, 1, MAX_CASH) ? null : 'Khoản nợ phải là số nguyên lớn hơn 0.'
    case 'ADMIN_LOAD_STATE':
      if (!isPlayable(a.state)) return 'Đoạn JSON này không phải một thế cờ hợp lệ.'
      return a.state.players.length === s.players.length
        ? null
        : `Thế cờ này có ${a.state.players.length} người, còn ván đang chơi có ${s.players.length} người.`
    case 'ADMIN_GRANT_MONOPOLY':
    case 'ADMIN_FORCE_BANKRUPT':
    case 'ADMIN_FORCE_NEXT_TURN':
    case 'ADMIN_APPLY_PRESET':
      return null
  }
}

const newCash = (player: Player, { amount, delta = 0 }: { amount?: number; delta?: number }): number =>
  amount ?? Math.max(player.cash + delta, 0)

/** Pure, like `applyAction`: returns the next state, or the very same object when the action is refused. */
export function applyAdminAction(state: GameState, action: AdminAction, rng: Rng): GameState {
  if (getAdminError(state, action)) return state
  const s = action.type === 'ADMIN_LOAD_STATE' ? seatAnew(action.state as GameState, state) : structuredClone(state)
  s.news = []
  s.isTampered = true
  // Whatever else changes, an open offer may no longer be worth what it was.
  if (action.type !== 'ADMIN_RIG_DICE') s.trade = null
  const onTurn = () => s.players[s.currentPlayerIndex]

  let about = 'playerId' in action ? playerById(s, action.playerId) : playerById(s, s.hostId)
  const announce = () => action.silent || tell(s, about, { kind: 'ADMIN', action: action.type })
  if (action.type !== 'ADMIN_FORCE_NEXT_TURN') announce()

  switch (action.type) {
    case 'ADMIN_RIG_DICE':
      Object.assign(s, { riggedDice: action.dice, riggedDiceLock: action.lock ?? false, riggedRolls: action.rolls ?? 1 })
      break

    case 'ADMIN_SET_CASH':
      about.cash = newCash(about, action)
      break

    case 'ADMIN_TELEPORT':
      if (action.triggerLanding && about !== onTurn()) giveTurn(s, about)
      if (about === onTurn()) interrupt(s)
      Object.assign(about, { position: action.tileId, inJail: false, jailTurns: 0 })
      if (action.triggerLanding) {
        // One step from the tile before it, so that arriving is the same as on foot, at GO as well.
        about.position = (action.tileId + BOARD.length - 1) % BOARD.length
        s.pendingSteps = 1
        finishMove(s, about, rng)
      }
      break

    case 'ADMIN_SET_PROPERTY':
      editDeed(s, action)
      announceMonopolies(state, s)
      break

    case 'ADMIN_GRANT_MONOPOLY':
      for (const i of streetsOf(action.groups)) Object.assign(s.properties[i], { ownerId: about.id, mortgaged: false })
      // Each of them would hold up a card of its own before the winner is shown.
      if (action.groups.length === 1) announceMonopolies(state, s)
      break

    case 'ADMIN_SET_JAIL': {
      const { inJail, getOutOfJailCards: count } = action
      if (inJail === true && !about.inJail) {
        const { canRoll } = s
        if (about === onTurn()) interrupt(s)
        sendToJail(s, about)
        if (about !== onTurn()) s.canRoll = canRoll
      }
      if (inJail === false && about.inJail) releaseFromJail(s, about)
      if (count !== undefined) dealJailCards(s, about, count)
      break
    }

    case 'ADMIN_TRIGGER_CARD':
      if (about !== onTurn()) giveTurn(s, about)
      interrupt(s)
      s.decks[action.deck] = s.decks[action.deck].filter((id) => id !== action.cardId)
      playCard(s, about, action.cardId)
      // No card is ever drawn in jail, so none of them opens the cell before it moves somebody.
      if (s.pendingSteps !== null) Object.assign(about, { inJail: false, jailTurns: 0 })
      break

    case 'ADMIN_FORCE_DEBT':
      if (about.cash >= action.amount) about.cash = 0
      s.debts.unshift({ debtorId: about.id, creditorId: null, amount: action.amount })
      break

    case 'ADMIN_FORCE_BANKRUPT': {
      s.auction = null
      if (about === onTurn()) interrupt(s)
      // Whoever they are in debt to gets everything, as usual. Otherwise it goes back to the bank.
      const debt = s.debts.find(({ debtorId }) => debtorId === about.id) ?? { debtorId: about.id, creditorId: null, amount: 0 }
      s.debts = [debt, ...s.debts.filter((other) => other !== debt)]
      goBankrupt(s, about)
      break
    }

    case 'ADMIN_FORCE_NEXT_TURN':
      giveTurn(s, s.players.find(({ id }) => id === action.targetPlayerId))
      about = onTurn()
      announce()
      break

    case 'ADMIN_APPLY_PRESET':
      for (const i of OWNABLE_TILES) s.properties[i] = newProperty()
      if (action.preset === 'MID_GAME') dealMidGame(s)
      break

    case 'ADMIN_LOAD_STATE':
      break
  }
  dropStale(s)
  settle(s)
  return s
}

/** The walk, the auction and the decision of the player on turn. Debts stay. */
function interrupt(s: GameState): void {
  Object.assign(s, { pendingSteps: null, auction: null, choice: null })
}

/** Starts the turn of the next player, or of this one, whatever everybody is still waiting for. */
function giveTurn(s: GameState, player?: Player): void {
  interrupt(s)
  s.debts = []
  if (player) s.currentPlayerIndex = s.players.indexOf(player) - 1
  nextTurn(s)
}

const lasting = (s: GameState, rounds: number): number => s.turn + rounds * playersInGame(s).length

function editDeed(s: GameState, edit: Extract<AdminAction, { type: 'ADMIN_SET_PROPERTY' }>): void {
  const { tileId, ownerId, level, mortgaged, festival, blackout } = edit
  const prop = s.properties[tileId]
  if (ownerId !== undefined) prop.ownerId = ownerId
  // As in the game: there is never a building on mortgaged land.
  if (level !== undefined) Object.assign(prop, { level, mortgaged: prop.mortgaged && level === 0 })
  if (mortgaged !== undefined) Object.assign(prop, { mortgaged, level: mortgaged ? 0 : prop.level })
  if (festival !== undefined) prop.festivalUntil = festival ? lasting(s, FESTIVAL_ROUNDS) : 0
  if (blackout !== undefined) prop.blackoutUntil = blackout ? lasting(s, BLACKOUT_ROUNDS) : 0
  if (!prop.ownerId) s.properties[tileId] = newProperty()
}

/** Cards of their own, so that none of the real ones ends up in two places. */
function dealJailCards(s: GameState, player: Player, count: number): void {
  player.jailCards.length = Math.min(player.jailCards.length, count)
  const held = s.players.flatMap(({ jailCards }) => jailCards)
  for (let n = 1; player.jailCards.length < count; n++) {
    if (!held.includes(`ADMIN-${n}`)) player.jailCards.push(`ADMIN-${n}`)
  }
}

/**
 * Everybody gets every so many streets, built up to one, two and three levels in turn, and the bank
 * keeps some to buy. Neighbors go to different people, so nobody has a whole color.
 */
function dealMidGame(s: GameState): void {
  const owners = [...playersInGame(s), null]
  const streets = OWNABLE_TILES.filter((i) => deedAt(i).kind === 'STREET')
  for (const [n, i] of streets.entries()) {
    const owner = owners[n % owners.length]
    if (owner) Object.assign(s.properties[i], { ownerId: owner.id, level: (1 + (Math.floor(n / owners.length) % 3)) as Level })
  }
  const taken = streets.filter((i) => s.properties[i].ownerId)
  s.properties[taken.at(-1)!].festivalUntil = lasting(s, FESTIVAL_ROUNDS)
  s.properties[taken[0]].blackoutUntil = lasting(s, BLACKOUT_ROUNDS)
}

/** An edit can pull the ground from under the auction or the decision that is going on. */
function dropStale(s: GameState): void {
  const { auction, debts } = s
  if (auction) {
    const leader = s.players.find(({ id }) => id === auction.highestBidderId)
    const isPayable = !leader || leader.cash >= auction.highestBid
    // Its countdown cannot end it while a debt is being settled.
    if (debts.length > 0 || s.properties[auction.tile].ownerId || !isPayable) s.auction = null
  }
  if (s.choice && !isStillOpen(s, s.choice)) s.choice = null
}

function isStillOpen(s: GameState, choice: NonNullable<GameState['choice']>): boolean {
  const player = s.players[s.currentPlayerIndex]
  if (choice === 'FESTIVAL' || choice === 'BLACKOUT') return OWNABLE_TILES.some((i) => canTarget(s, player.id, choice, i))
  const tile = player.position
  const prop = s.properties[tile] as PropertyState | undefined
  if (!prop) return false
  if (choice === 'BUY') return !prop.ownerId
  if (choice === 'UPGRADE') return prop.ownerId === player.id && canUpgrade(s, player, tile)
  return ![null, player.id].includes(prop.ownerId) && canBuyOut(s, tile) && player.cash >= buyoutPrice(s, tile)
}

// ---------- Loading a game ----------

/**
 * The same position for the people who are sitting here: the first player of the saved game becomes the
 * first one at this table, and so on. Ids belong to a room, so those of the saved game mean nothing in it.
 */
function seatAnew(saved: GameState, { players, hostId }: GameState): GameState {
  const ids = new Map(saved.players.map(({ id }, seat) => [id, players[seat].id]))
  const s = JSON.parse(JSON.stringify(saved), (_, value) => ids.get(value) ?? value) as GameState
  s.players.forEach((player, seat) => {
    const { id, name, token, dice, bot } = players[seat]
    Object.assign(player, { id, name, token, dice, bot })
  })
  s.hostId = hostId
  return s
}

const isInt = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): boolean =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isListOf = (value: unknown, isGood: (item: unknown) => boolean): boolean => Array.isArray(value) && value.every(isGood)
const areFlags = (...values: unknown[]): boolean => values.every((value) => typeof value === 'boolean')

/** Several times what a real game takes. Every screen gets sent all of it, in one message of limited size. */
const MAX_LENGTH = 12_000

/** Every screen at the table is about to draw it, and every bot to think about it, so each part has to be there and make sense. */
function isPlayable(raw: unknown): raw is GameState {
  if (!isRecord(raw) || JSON.stringify(raw).length > MAX_LENGTH) return false
  const s = raw as unknown as GameState
  const { players, rules, decks } = s
  if (!Array.isArray(players) || !players.every(isRecord) || !isRecord(rules) || !isRecord(decks) || !isRecord(s.properties)) return false
  const ids = players.map(({ id }) => id)
  const isSomebody = (id: unknown) => typeof id === 'string' && ids.includes(id)
  const isNobodyOr = (id: unknown) => id === null || isSomebody(id)
  const isCard = (id: unknown) => CARDS.some((card) => card.id === id)
  const left = players.filter(({ bankrupt }) => !bankrupt)

  return (
    isInt(players.length, 2, 4) &&
    new Set(ids).size === ids.length &&
    players.every(
      (p) =>
        typeof p.id === 'string' &&
        isInt(p.cash, 0, MAX_CASH * 10) &&
        isInt(p.position, 0, BOARD.length - 1) &&
        areFlags(p.inJail, p.bankrupt) &&
        (!p.inJail || p.position === JAIL_TILE) &&
        isInt(p.jailTurns, 0, 2) &&
        isListOf(p.jailCards, (id) => typeof id === 'string') &&
        (p.bankrupt ? isInt(p.eliminatedAtTurn, 1) : p.eliminatedAtTurn === null),
    ) &&
    areFlags(rules.speedMode, rules.freeParkingJackpot, rules.doubleGoBonus, rules.survivalMode, s.canRoll) &&
    [2000, 3000, 5000].includes(rules.startingCash) &&
    [null, 900, 1200, 1800].includes(rules.matchDurationSec) &&
    isInt(s.currentPlayerIndex, 0, players.length - 1) &&
    isInt(s.turn, 1) &&
    isInt(s.doublesCount, 0, 3) &&
    isInt(s.tradesThisTurn, 0) &&
    isInt(s.jackpot, 0) &&
    (s.dice === null || isRoll(s.dice)) &&
    (s.riggedDice == null || isRoll(s.riggedDice)) &&
    (s.pendingSteps === null || isInt(s.pendingSteps, 1 - BOARD.length, BOARD.length)) &&
    [null, 'BUY', 'UPGRADE', 'BUYOUT', 'FESTIVAL', 'BLACKOUT'].includes(s.choice) &&
    [s.pendingSteps, s.auction, s.choice].filter((pending) => pending !== null).length <= 1 &&
    OWNABLE_TILES.every((i) => {
      const prop: unknown = s.properties[i]
      if (!isRecord(prop) || !isNobodyOr(prop.ownerId) || !isInt(prop.level, 0, 3) || !areFlags(prop.mortgaged)) return false
      const isBare = prop.level === 0
      if (!isBare && (deedAt(i).kind !== 'STREET' || prop.mortgaged)) return false
      return isInt(prop.festivalUntil, 0) && isInt(prop.blackoutUntil, 0) && (prop.ownerId !== null || (isBare && !prop.mortgaged))
    }) &&
    (s.auction === null ||
      (isRecord(s.auction) &&
        OWNABLE_TILES.includes(s.auction.tile) &&
        isInt(s.auction.highestBid, 0) &&
        isInt(s.auction.bidCount, 0) &&
        isNobodyOr(s.auction.highestBidderId) &&
        isListOf(s.auction.bidderIds, isSomebody))) &&
    isListOf(s.debts, (debt) => isRecord(debt) && isSomebody(debt.debtorId) && isNobodyOr(debt.creditorId) && isInt(debt.amount, 0)) &&
    isListOf(decks.CHANCE, isCard) &&
    isListOf(decks.FORTUNE, isCard) &&
    (s.lastCard === null || (isRecord(s.lastCard) && isSomebody(s.lastCard.playerId) && isCard(s.lastCard.cardId))) &&
    isListOf(s.eliminatedOrder, isSomebody) &&
    s.eliminatedOrder.length === players.length - left.length &&
    isNobodyOr(s.winnerId) &&
    [null, 'TRIPLE_MONOPOLY', 'BANKRUPTCY', 'TIME_UP'].includes(s.endReason) &&
    (s.winnerId === null) === (s.endReason === null) &&
    // Somebody has to be able to go on.
    (s.winnerId !== null || (left.length > 1 && !players[s.currentPlayerIndex].bankrupt))
  )
}
