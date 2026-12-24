import { BOARD, deedAt, OWNABLE_TILES, setOf, STATION_RENTS, UTILITY_RENTS } from '../engine/boardData'
import { cardById } from '../engine/cardsData'
import {
  activePlayerId,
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
import type { ColorGroup, GameAction, GameState, Level, TradeSide } from '../engine/types'
import type { Move } from '../network/protocol'
import { money } from '../scene/print'

// What the panels around the board say and offer. Plain functions of the state, one player's view of it.

/** By level. */
export const LEVEL_NAMES = ['Chỉ đất', 'Nhà nhỏ', 'Biệt thự', 'Khách sạn'] as const

export interface Offer {
  move: Move
  label: string
  /** In small print below the label. */
  detail?: string
  /** The usual thing to do; everything else is an alternative to it. */
  isMain?: boolean
}

const nameFor = (state: GameState, myId: string, id: string | null): string =>
  id === myId ? 'bạn' : (state.players.find((p) => p.id === id)?.name ?? 'ngân hàng')

const upperFirst = (text: string): string => text[0].toUpperCase() + text.slice(1)

const describeSide = ({ cash, tiles, jailCards }: TradeSide): string =>
  [cash && money(cash), ...tiles.map((i) => BOARD[i].name), jailCards && `${jailCards} thẻ Miễn Tù`]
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
    { move: { type: 'ROLL_DICE' }, label: 'Tung Xúc Xắc', isMain: true },
    { move: { type: 'PAY_JAIL_FINE' }, label: `Nộp ${money(JAIL_FINE)} ra tù` },
    { move: { type: 'USE_JAIL_CARD' }, label: 'Dùng thẻ Miễn Tù' },
    { move: { type: 'DECLARE_BANKRUPTCY' }, label: 'Tuyên bố phá sản' },
    { move: { type: 'END_TURN' }, label: 'Kết thúc lượt', isMain: true },
  ])
}

export interface Decision {
  kind: 'BUY' | 'UPGRADE'
  tile: number
  cash: number
  /** One per level that can be had right away, cheapest first. */
  options: {
    level: Level
    price: number
    /** Part of the price that somebody who builds later does not pay. */
    surcharge: number
    /** What it will bring in, in words. */
    rent: string
    move: Move
    isAffordable: boolean
  }[]
  skip: Offer
}

/** What this player has to decide about the tile they have landed on, or null. */
export function decisionFor(state: GameState, myId: string): Decision | null {
  const { phase, choice, properties } = state
  if (phase !== 'ACTION' || (choice !== 'BUY' && choice !== 'UPGRADE') || activePlayerId(state) !== myId) return null
  const { position: tile, cash } = state.players.find((p) => p.id === myId)!
  const option = (level: Level, price: number, surcharge: number, move: Move): Decision['options'][number] => {
    const mine = { ...properties, [tile]: { ...properties[tile], ownerId: myId, level } }
    const rent = rentText({ ...state, properties: mine }, tile)
    return { level, price, surcharge, rent, move, isAffordable: cash >= price }
  }
  if (choice === 'UPGRADE') {
    const next = (properties[tile].level + 1) as Level
    const options = [option(next, nextLevelCost(state, tile), 0, { type: 'BUILD_HOUSE', tile })]
    return { kind: choice, tile, cash, options, skip: { move: { type: 'SKIP_UPGRADE' }, label: 'Bỏ qua' } }
  }
  const deed = deedAt(tile)
  const costs = deed.kind === 'STREET' ? deed.buildCosts : []
  const options = ([0, 1, 2] as const).slice(0, deed.kind === 'STREET' ? 3 : 1).map((level) => {
    const price = purchasePrice(tile, level)
    const later = costs.slice(0, level).reduce((sum, cost) => sum + cost, deed.price)
    return option(level, price, price - later, { type: 'BUY_PROPERTY', level })
  })
  return { kind: choice, tile, cash, options, skip: { move: { type: 'DECLINE_BUY' }, label: 'Đấu giá' } }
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

/** What the table is waiting for, in one or two sentences. */
export function situation(state: GameState, myId: string): string {
  const { phase, auction, trade, debts, choice, doublesCount, winnerId } = state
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
      if (!isMe) return actor.inJail ? `${who} đang ngồi tù, chờ tung xúc xắc.` : `Đợi ${who} tung xúc xắc.`
      if (actor.inJail) {
        return actor.jailTurns === 2
          ? `Bạn đang ngồi tù. Lần này không đổ được đôi thì phải nộp ${money(JAIL_FINE)}.`
          : 'Bạn đang ngồi tù. Đổ được đôi thì ra, không thì đợi lượt sau.'
      }
      return doublesCount > 0 ? 'Bạn vừa đổ đôi nên được tung thêm lần nữa.' : 'Tới lượt bạn tung xúc xắc.'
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
        ? `${debt} Chọn đất của bạn trên bàn cờ để bán nhà hoặc thế chấp.`
        : `${debt} Bán hết tài sản cũng không đủ trả.`
    }
    case 'END_TURN':
      if (!isMe) return `Đợi ${who} kết thúc lượt.`
      return OWNABLE_TILES.some((i) => state.properties[i].ownerId === myId)
        ? 'Chọn đất của bạn để xây nhà hoặc thế chấp.'
        : 'Bạn đi xong rồi.'
    case 'GAME_OVER':
      return `${upperFirst(name(winnerId))} thắng cuộc!`
  }
}

/** The card on the table, or null as soon as something else matters more. The next roll clears it. */
export function lastCardText(state: GameState, myId: string): string | null {
  if (!state.lastCard || state.phase === 'AUCTION' || state.phase === 'GAME_OVER') return null
  const { playerId, cardId } = state.lastCard
  const { deck, text } = cardById(cardId)
  return `${upperFirst(nameFor(state, myId, playerId))} rút thẻ ${deck === 'CHANCE' ? 'Cơ Hội' : 'Khí Vận'}: “${text}”`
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

/** Colors that have come into one hand between two states of a game. */
export function newMonopolies(before: GameState, after: GameState): { ownerId: string; group: ColorGroup }[] {
  return OWNABLE_TILES.flatMap((i) => {
    const deed = deedAt(i)
    const { ownerId } = after.properties[i]
    if (deed.kind !== 'STREET' || setOf(i)[0] !== i || !isMonopoly(after, i)) return []
    return isMonopoly(before, i) && before.properties[i].ownerId === ownerId ? [] : [{ ownerId: ownerId!, group: deed.group }]
  })
}
