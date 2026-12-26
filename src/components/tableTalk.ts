import { BOARD, deedAt, OWNABLE_TILES, setOf, STATION_RENTS, UTILITY_RENTS } from '../engine/boardData'
import {
  activePlayerId,
  buyoutPrice,
  getActionError,
  getRent,
  houseRefund,
  isMonopoly,
  JAIL_FINE,
  mortgageValue,
  nextLevelCost,
  purchasePrice,
  unmortgageCost,
} from '../engine/reducer'
import type { BotPersonality, DiceSet, EndReason, GameAction, GameState, Level, TradeSide } from '../engine/types'
import type { Move } from '../network/protocol'
import { GROUP_NAMES, money, type Picks } from '../scene/print'

// What the panels around the board say and offer. Plain functions of the state, one player's view of it.

/** By level. */
export const LEVEL_NAMES = ['Chỉ đất', 'Nhà nhỏ', 'Biệt thự', 'Khách sạn'] as const

/** What hangs below the sum of the dice, if there is anything to cheer. Only the two finest sets cheer for a high one. */
export function cheerOf(set: DiceSet, sum: number, isDouble: boolean): string | null {
  if (set === 'DRAGON' && sum === 12) return '12 · CỰC PHẨM'
  if (isDouble) return set === 'CREAM' || set === 'DRAGON' ? 'ĐỔ ĐÔI!' : 'ĐỔ ĐÔI'
  return sum >= 10 && (set === 'WOOD' || set === 'DRAGON') ? 'ĐIỂM CAO' : null
}

/** How a bot plays: in a word for its card, and in a few for the lobby. */
export const BOT_HABITS: Record<BotPersonality, { trait: string; habit: string }> = {
  AGGRESSIVE: { trait: 'Liều', habit: 'Thấy đất là mua' },
  TRADER: { trait: 'Buôn', habit: 'Hay gạ đổi đất' },
  CAUTIOUS: { trait: 'Kỹ', habit: 'Giữ tiền, ít liều' },
}

export interface Offer {
  move: Move
  label: string
  /** In small print below the label. */
  detail?: string
  /** The usual thing to do; everything else is an alternative to it. */
  isMain?: boolean
}

export const nameFor = (state: GameState, myId: string, id: string | null): string =>
  id === myId ? 'bạn' : (state.players.find((p) => p.id === id)?.name ?? 'ngân hàng')

export const upperFirst = (text: string): string => text[0].toUpperCase() + text.slice(1)

export const describeSide = ({ cash, tiles, jailCards }: TradeSide): string =>
  [cash && money(cash), ...tiles.map((i) => BOARD[i].name), jailCards && `${jailCards} Giấy Thoát Tù`]
    .filter(Boolean)
    .join(' + ') || 'không gì cả'

const legal = (state: GameState, playerId: string, offers: Offer[]): Offer[] =>
  offers.filter(({ move }) => !getActionError(state, { ...move, playerId } as GameAction))

/** Everything this player may do now, apart from `decisionFor` and from what needs a tile of their choice. */
export function offersFor(state: GameState, myId: string): Offer[] {
  const { auction, trade } = state
  return legal(state, myId, [
    ...(trade
      ? [
          { move: { type: 'RESPOND_TRADE' as const, tradeId: trade.id, accept: true }, label: 'Đồng ý', isMain: true },
          {
            move: { type: 'RESPOND_TRADE' as const, tradeId: trade.id, accept: false },
            label: trade.fromId === myId ? 'Rút lại đề nghị' : 'Từ chối',
          },
        ]
      : []),
    ...(auction ? [20, 50, 100, 200] : []).map((more) => {
      const amount = auction!.highestBid + more
      return { move: { type: 'PLACE_BID' as const, amount }, label: `+${money(more)}`, detail: `Trả ${money(amount)}` }
    }),
    { move: { type: 'PASS_BID' }, label: 'Bỏ' },
    { move: { type: 'ROLL_DICE' }, label: 'Đổ xúc xắc', isMain: true },
    { move: { type: 'PAY_JAIL_FINE' }, label: `Nộp ${money(JAIL_FINE)} ra tù` },
    { move: { type: 'USE_JAIL_CARD' }, label: 'Dùng Giấy Thoát Tù' },
    { move: { type: 'DECLARE_BANKRUPTCY' }, label: 'Tuyên bố phá sản' },
    { move: { type: 'END_TURN' }, label: 'Kết thúc lượt', isMain: true },
  ])
}

export interface Decision {
  kind: 'BUY' | 'UPGRADE' | 'BUYOUT'
  tile: number
  cash: number
  /** Who sells, unless it is the bank. */
  owner: string | null
  /** One per level that can be had right away, cheapest first. */
  options: {
    level: Level
    price: number
    /** Part of the price that somebody who builds later does not pay. */
    surcharge: number
    /** What it will bring in, in words. */
    rent: string
    /** How many visitors it takes until the price has come back in. */
    payback: number
    move: Move
    isAffordable: boolean
  }[]
  skip: Offer
}

/** With the most common roll, as the rent of a company depends on it. */
const usualRent = (state: GameState, tile: number): number => getRent({ ...state, dice: [3, 4] }, tile)

/** The most that this player's next roll can cost, wherever it leads: a tax, or the rent on somebody else's tile. */
export function steepestToll(state: GameState, myId: string): { amount: number; place: string } {
  const { position } = state.players.find((p) => p.id === myId)!
  const tolls = Array.from({ length: 11 }, (_, i) => {
    const index = (position + 2 + i) % BOARD.length
    const tile = BOARD[index]
    const isOthers = OWNABLE_TILES.includes(index) && ![null, myId].includes(state.properties[index].ownerId)
    return { amount: tile.kind === 'TAX' ? tile.amount : isOthers ? usualRent(state, index) : 0, place: tile.name }
  })
  return tolls.reduce((worst, toll) => (toll.amount > worst.amount ? toll : worst))
}

/** How far this player is from having all of a street's color, once the street is theirs. Null for what has no color. */
export function colorGoal(state: GameState, myId: string, tile: number): { color: string; missing: string[] } | null {
  const deed = deedAt(tile)
  if (deed.kind !== 'STREET') return null
  const missing = setOf(tile).filter((i) => i !== tile && state.properties[i].ownerId !== myId)
  return {
    color: GROUP_NAMES[deed.group],
    missing: missing.map((i) => {
      const { ownerId } = state.properties[i]
      return BOARD[i].name + (ownerId ? ` (của ${nameFor(state, myId, ownerId)})` : '')
    }),
  }
}

/** What this player has to decide about the tile they have landed on, or null. */
export function decisionFor(state: GameState, myId: string): Decision | null {
  const { phase, choice, properties } = state
  if (phase !== 'ACTION' || activePlayerId(state) !== myId) return null
  if (choice !== 'BUY' && choice !== 'UPGRADE' && choice !== 'BUYOUT') return null
  const { position: tile, cash } = state.players.find((p) => p.id === myId)!
  const option = (level: Level, price: number, surcharge: number, move: Move): Decision['options'][number] => {
    const mine = { ...properties, [tile]: { ...properties[tile], ownerId: myId, level } }
    const after = { ...state, properties: mine }
    // A festival or a blackout is over long before the price has come back in.
    const lasting = (s: GameState) =>
      usualRent({ ...s, properties: { ...s.properties, [tile]: { ...s.properties[tile], festivalUntil: 0, blackoutUntil: 0 } } }, tile)
    // Somebody who builds has had the rent of the level before anyway.
    const payback = Math.ceil(price / (lasting(after) - (choice === 'UPGRADE' ? lasting(state) : 0)))
    return { level, price, surcharge, rent: rentText(after, tile), payback, move, isAffordable: cash >= price }
  }
  if (choice === 'UPGRADE') {
    const next = (properties[tile].level + 1) as Level
    const options = [option(next, nextLevelCost(state, tile), 0, { type: 'BUILD_HOUSE', tile })]
    return { kind: choice, tile, cash, owner: null, options, skip: { move: { type: 'SKIP_UPGRADE' }, label: 'Bỏ qua' } }
  }
  if (choice === 'BUYOUT') {
    const { ownerId, level } = properties[tile]
    const options = [option(level, buyoutPrice(state, tile), 0, { type: 'BUYOUT_PROPERTY' })]
    const skip = { move: { type: 'DECLINE_BUYOUT' as const }, label: 'Bỏ qua' }
    return { kind: choice, tile, cash, owner: nameFor(state, myId, ownerId), options, skip }
  }
  const deed = deedAt(tile)
  const costs = deed.kind === 'STREET' ? deed.buildCosts : []
  const options = ([0, 1, 2] as const).slice(0, deed.kind === 'STREET' ? 3 : 1).map((level) => {
    const price = purchasePrice(tile, level)
    const later = costs.slice(0, level).reduce((sum, cost) => sum + cost, deed.price)
    return option(level, price, price - later, { type: 'BUY_PROPERTY', level })
  })
  return { kind: choice, tile, cash, owner: null, options, skip: { move: { type: 'DECLINE_BUY' }, label: 'Đấu giá' } }
}

/** What this player may do with one tile. */
export function tileOffers(state: GameState, myId: string, tile: number): Offer[] {
  const property = state.properties[tile]
  if (!property) return []
  const { level } = property
  return legal(state, myId, [
    { move: { type: 'APPLY_FESTIVAL', tile }, label: 'Mở lễ hội ở đây', isMain: true },
    { move: { type: 'APPLY_BLACKOUT', tile }, label: 'Cúp điện ô này', isMain: true },
    { move: { type: 'BUILD_HOUSE', tile }, label: `Lên Cấp ${level + 1} (-${money(nextLevelCost(state, tile))})` },
    { move: { type: 'SELL_HOUSE', tile }, label: `Bán Cấp ${level} (+${money(houseRefund(tile, level))})` },
    { move: { type: 'MORTGAGE', tile }, label: `Thế chấp (+${money(mortgageValue(tile))})` },
    { move: { type: 'UNMORTGAGE', tile }, label: `Chuộc lại (-${money(unmortgageCost(tile))})` },
  ])
}

/**
 * The tiles that this player can pick on the board: for a festival or a blackout, or to raise money, which a debt
 * asks for and `isRaising` stands for at any other time. Null when there is nothing to pick.
 */
export function picksFor(state: GameState, myId: string, isRaising: boolean): Picks | null {
  const can = (type: 'APPLY_FESTIVAL' | 'APPLY_BLACKOUT' | 'SELL_HOUSE' | 'MORTGAGE', tile: number) =>
    !getActionError(state, { type, tile, playerId: myId })
  const picks: Picks = new Map(
    OWNABLE_TILES.flatMap((tile): [number, { isSale: boolean; gain: string } | null][] => {
      if (can('APPLY_FESTIVAL', tile) || can('APPLY_BLACKOUT', tile)) return [[tile, null]]
      if (!isRaising && state.phase !== 'DEBT_RESOLUTION') return []
      const { level } = state.properties[tile]
      if (can('SELL_HOUSE', tile)) return [[tile, { isSale: true, gain: `+${money(houseRefund(tile, level))}` }]]
      return can('MORTGAGE', tile) ? [[tile, { isSale: false, gain: `+${money(mortgageValue(tile))}` }]] : []
    }),
  )
  return picks.size > 0 ? picks : null
}

/** What the player on turn is up to, to be read after their name. Null when there is nothing to wait for. */
export function doingOf(state: GameState, myId: string): string | null {
  if (state.trade) return 'đang thương lượng đổi đất'
  const actor = state.players.find((p) => p.id === activePlayerId(state))!
  switch (state.phase) {
    case 'ROLL':
      return actor.inJail ? 'đang đổ xúc xắc ra tù' : 'đang đổ xúc xắc'
    case 'ACTION':
      return {
        BUY: 'đang mua đất',
        UPGRADE: 'đang nâng cấp nhà',
        BUYOUT: 'đang tính mua lại đất',
        FESTIVAL: 'đang chọn chỗ mở lễ hội',
        BLACKOUT: 'đang chọn ô để cúp điện',
      }[state.choice!]
    case 'DEBT_RESOLUTION':
      return `đang xoay ${money(state.debts[0].amount)} trả ${nameFor(state, myId, state.debts[0].creditorId)}`
    case 'END_TURN':
      // A bot is done in a moment, too short to read about it.
      return actor.bot ? null : 'đang xem lại nhà đất'
    default:
      return null
  }
}

/** Whether this player needs more than a button in the middle: for bids, offers, debts, and to choose a tile. */
export function needsPanel(state: GameState, myId: string): boolean {
  const { phase, trade, choice } = state
  if (trade) return trade.fromId === myId || trade.toId === myId
  const isMine = activePlayerId(state) === myId
  return phase === 'AUCTION' || (isMine && (phase === 'DEBT_RESOLUTION' || choice === 'FESTIVAL' || choice === 'BLACKOUT'))
}

const VICTORIES: Record<EndReason, (winner: string) => string> = {
  TRIPLE_MONOPOLY: (winner) => `${winner} thắng cuộc vì gom trọn 3 nhóm màu!`,
  BANKRUPTCY: (winner) => `${winner} thắng cuộc, mọi đối thủ đã phá sản!`,
  TIME_UP: (winner) => `Hết giờ! ${winner} giàu nhất bàn nên thắng cuộc.`,
}

/** What the table is waiting for, in one or two sentences. */
export function situation(state: GameState, myId: string): string {
  const { phase, auction, trade, debts, choice, doublesCount, winnerId, endReason } = state
  const name = (id: string | null) => nameFor(state, myId, id)
  const actor = state.players.find((p) => p.id === activePlayerId(state))!
  const isMe = actor.id === myId
  const who = name(actor.id)
  const place = BOARD[actor.position].name

  if (trade) {
    const [from, to] = [name(trade.fromId), name(trade.toId)]
    if (trade.toId === myId) {
      return `${from} muốn lấy ${describeSide(trade.receive)} của bạn, đổi lại đưa bạn ${describeSide(trade.give)}.`
    }
    return trade.fromId === myId ? `Đang đợi ${to} trả lời đề nghị của bạn.` : `${from} đang hỏi đổi đất với ${to}.`
  }

  switch (phase) {
    case 'LOBBY':
      return ''
    case 'ROLL':
      if (!isMe) return actor.inJail ? `${who} đang ngồi tù, chờ đổ xúc xắc.` : `Đợi ${who} đổ xúc xắc.`
      if (actor.inJail) {
        return actor.jailTurns === 2
          ? `Bạn đang ngồi tù. Lần này không đổ được đôi thì phải nộp ${money(JAIL_FINE)}.`
          : 'Bạn đang ngồi tù. Đổ được đôi thì ra, không thì đợi lượt sau.'
      }
      return doublesCount > 0 ? 'Bạn vừa đổ đôi nên được đổ thêm lần nữa.' : 'Tới lượt bạn đổ xúc xắc.'
    case 'MOVING':
      return `${upperFirst(who)} đang đi.`
    case 'ACTION': {
      if (choice === 'FESTIVAL') {
        return isMe
          ? 'Chọn một ô đất của bạn trên bàn cờ để mở lễ hội, tiền thuê nhân đôi trong 3 vòng.'
          : `${who} đang chọn chỗ mở lễ hội.`
      }
      if (choice === 'BLACKOUT') {
        return isMe
          ? 'Chọn một ô đất của người khác trên bàn cờ để cúp điện, ô đó mất tiền thuê trong 1 vòng.'
          : `${who} đang chọn ô để cúp điện.`
      }
      if (choice === 'UPGRADE') {
        return isMe ? `Bạn có nâng cấp ${place} không?` : `${who} đang tính xem có nâng cấp ${place} không.`
      }
      if (choice === 'BUYOUT') {
        const owner = name(state.properties[actor.position].ownerId)
        return isMe
          ? `Bạn có mua lại ${place} của ${owner} với giá ${money(buyoutPrice(state, actor.position))} không?`
          : `${who} đang tính xem có mua lại ${place} của ${owner} không.`
      }
      if (!isMe) return `${who} đang tính xem có mua ${place} không.`
      const { price } = deedAt(actor.position)
      return actor.cash >= price
        ? `Bạn có mua ${place} với giá ${money(price)} không?`
        : `${place} giá ${money(price)} mà bạn chỉ còn ${money(actor.cash)}. Bạn thế chấp bớt đất để mua, hoặc đem ô này ra đấu giá.`
    }
    case 'AUCTION': {
      const { tile, highestBid, highestBidderId, bidderIds } = auction!
      const lead = highestBidderId
        ? `${upperFirst(name(highestBidderId))} đang trả cao nhất, ${money(highestBid)}.`
        : 'Chưa ai trả giá.'
      return `Đấu giá ${BOARD[tile].name}. ${lead}${bidderIds.includes(myId) ? '' : ' Bạn không tham gia nữa.'}`
    }
    case 'DEBT_RESOLUTION': {
      const { creditorId, amount } = debts[0]
      if (!isMe) return `${who} đang xoay tiền trả ${name(creditorId)} ${money(amount)}.`
      const debt = `Bạn nợ ${name(creditorId)} ${money(amount)} mà chỉ còn ${money(actor.cash)}.`
      return getActionError(state, { type: 'DECLARE_BANKRUPTCY', playerId: myId })
        ? `${debt} Bấm bảng giá trên ô để bán nhà hoặc thế chấp.`
        : `${debt} Bán hết tài sản cũng không đủ trả.`
    }
    case 'END_TURN': {
      if (!isMe) return `Đợi ${who} kết thúc lượt.`
      const canBuild = OWNABLE_TILES.some((tile) => !getActionError(state, { type: 'BUILD_HOUSE', playerId: myId, tile }))
      const canMortgage = OWNABLE_TILES.some((tile) => !getActionError(state, { type: 'MORTGAGE', playerId: myId, tile }))
      if (canBuild && canMortgage) return 'Chọn đất của bạn để xây nhà hoặc thế chấp.'
      if (canBuild) return 'Chọn đất của bạn để xây nhà.'
      if (canMortgage) return 'Chọn đất của bạn để thế chấp.'
      return 'Bạn đi xong rồi.'
    }
    case 'GAME_OVER':
      return VICTORIES[endReason!](upperFirst(name(winnerId)))
  }
}

/** What a player wants to know about a tile before stepping on it. */
export function tileFacts(state: GameState, myId: string, index: number): string {
  const tile = BOARD[index]
  const { rules, jackpot, turn } = state
  switch (tile.kind) {
    case 'GO':
      return `Đi qua nhận 300k${rules.doubleGoBonus ? ', dừng đúng ô nhận 600k' : ''}.`
    case 'JAIL':
      return 'Đi ngang thì chỉ ghé thăm, không mất gì.'
    case 'GO_TO_JAIL':
      return 'Dừng ở đây là vào tù ngay.'
    case 'FREE_PARKING':
      return rules.freeParkingJackpot ? `Quỹ đang có ${money(jackpot)}, ai dừng ở đây nhận hết.` : 'Nghỉ chân, không mất gì.'
    case 'TAX':
      return `Dừng ở đây phải nộp ${money(tile.amount)}.`
    case 'CHANCE':
    case 'FORTUNE':
      return `Dừng ở đây được rút một thẻ ${tile.name}.`
  }

  const { ownerId, level, mortgaged, festivalUntil, blackoutUntil } = state.properties[index]
  if (!ownerId) return `Giá ${money(tile.price)}, chưa có chủ.`
  const owner = `Đất của ${nameFor(state, myId, ownerId)}`
  if (mortgaged) return `${owner}, đang thế chấp nên không thu tiền thuê.`
  if (turn <= blackoutUntil) return `${owner}, đang cúp điện nên không thu được tiền thuê.`
  const built = level > 0 ? `, có ${LEVEL_NAMES[level].toLowerCase()}` : ''
  const festival = turn <= festivalUntil ? ' Đang lễ hội, đã tính gấp đôi.' : ''
  return `${owner}${built}. Tiền thuê ${rentText(state, index)}.${festival}`
}

/** In words, because the rent of a company depends on the roll that leads there. */
function rentText(state: GameState, index: number): string {
  if (BOARD[index].kind !== 'UTILITY') return money(getRent(state, index))
  const { ownerId, festivalUntil } = state.properties[index]
  const rate = UTILITY_RENTS[setOf(index).filter((i) => state.properties[i].ownerId === ownerId).length - 1]
  return `${money(state.turn <= festivalUntil ? rate * 2 : rate)} nhân với số nút xúc xắc`
}

/** The rents printed on a deed, for what its owner has now and for what they could still get. */
export function rentRows(state: GameState, index: number): { label: string; rent: string; isCurrent: boolean }[] {
  const deed = deedAt(index)
  const { ownerId, level } = state.properties[index]
  const owned = setOf(index).filter((i) => ownerId !== null && state.properties[i].ownerId === ownerId).length
  if (deed.kind === 'STREET') {
    const factor = isMonopoly(state, index) ? 2 : 1
    return ['Đất trống', 'Cấp 1 Nhà', 'Cấp 2 Biệt thự', 'Cấp 3 Khách sạn'].map((label, i) => ({
      label,
      rent: money(deed.rents[i] * factor),
      isCurrent: ownerId !== null && level === i,
    }))
  }
  return deed.kind === 'STATION'
    ? STATION_RENTS.map((rent, i) => ({ label: `Có ${i + 1} ga`, rent: money(rent), isCurrent: owned === i + 1 }))
    : UTILITY_RENTS.map((rent, i) => ({ label: `Có ${i + 1} công ty`, rent: `${money(rent)} × số nút`, isCurrent: owned === i + 1 }))
}
