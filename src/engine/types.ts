// All money in the engine is an integer number of thousand đồng (60 = 60k, 1500 = 1.5M).

/** Returns a float in [0, 1), like Math.random. Injected so every action can be replayed. */
export type Rng = () => number

export type Phase =
  | 'LOBBY'
  | 'ROLL'
  | 'MOVING'
  | 'ACTION'
  | 'AUCTION'
  | 'DEBT_RESOLUTION'
  | 'END_TURN'
  | 'GAME_OVER'

// ---------- Board ----------

export type ColorGroup =
  | 'BROWN'
  | 'LIGHT_BLUE'
  | 'PINK'
  | 'ORANGE'
  | 'RED'
  | 'YELLOW'
  | 'GREEN'
  | 'DARK_BLUE'

export type DeckKind = 'CHANCE' | 'FORTUNE'

export interface StreetTile {
  kind: 'STREET'
  name: string
  group: ColorGroup
  price: number
  /** Rent at levels 0 to 3, before a monopoly doubles it. */
  rents: readonly [number, number, number, number]
  /** Base price of going up to level 1, 2 and 3. */
  buildCosts: readonly [number, number, number]
}

export type OwnableTile = StreetTile | { kind: 'STATION' | 'UTILITY'; name: string; price: number }

export type Tile =
  | OwnableTile
  | { kind: 'TAX'; name: string; amount: number }
  | { kind: 'GO' | 'JAIL' | 'FREE_PARKING' | 'GO_TO_JAIL' | DeckKind; name: string }

// ---------- Cards ----------

export type CardEffect =
  /** Positive: the bank pays the player. Negative: the player pays the bank. */
  | { kind: 'MONEY'; amount: number }
  /** Positive: every opponent pays the player. Negative: the player pays every opponent. */
  | { kind: 'MONEY_EACH'; amount: number }
  | { kind: 'REPAIR'; perHouse: number; perHotel: number }
  | { kind: 'MOVE_TO'; tile: number }
  | { kind: 'MOVE_BY'; steps: number }
  | { kind: 'MOVE_NEAREST'; tileKind: 'STATION' | 'UTILITY' }
  | { kind: 'GO_TO_JAIL' }
  | { kind: 'JAIL_FREE' }
  | { kind: 'FESTIVAL' }
  | { kind: 'BLACKOUT' }

export interface Card {
  id: string
  deck: DeckKind
  text: string
  effect: CardEffect
}

// ---------- Players & properties ----------

export type Token = 'ROBOT' | 'CUB' | 'PHO' | 'PHIN' | 'DRAGON' | 'CYCLO'

/** Only for show, but everybody at the table sees them roll. */
export type DiceSet = 'CREAM' | 'CERAMIC' | 'WOOD' | 'DRAGON'

/** Hổ báo, Cò đất, Chắc cốp. */
export type BotPersonality = 'AGGRESSIVE' | 'TRADER' | 'CAUTIOUS'

export interface Player {
  id: string
  name: string
  token: Token
  dice: DiceSet
  /** null for a human. */
  bot: BotPersonality | null
  cash: number
  position: number
  inJail: boolean
  /** Failed escape rolls during the current stay. */
  jailTurns: number
  /** Ids of the get-out-of-jail cards in hand; they stay out of the deck meanwhile. */
  jailCards: string[]
  bankrupt: boolean
  /** The `GameState.turn` in which the player went bankrupt. */
  eliminatedAtTurn: number | null
}

/** What the lobby knows about a player before the game starts. */
export type Seat = Pick<Player, 'id' | 'name' | 'token' | 'dice' | 'bot'>

/** Land only, small house, villa, hotel. */
export type Level = 0 | 1 | 2 | 3

export interface PropertyState {
  ownerId: string | null
  level: Level
  mortgaged: boolean
  /** Last `GameState.turn` on which rent is doubled; 0 = no festival. */
  festivalUntil: number
  /** Last `GameState.turn` on which rent is blocked; 0 = no blackout. */
  blackoutUntil: number
}

// ---------- Pending situations ----------

export interface AuctionState {
  tile: number
  highestBid: number
  highestBidderId: string | null
  /** Players who have not passed yet. */
  bidderIds: string[]
  /** Goes up with every bid: restart the countdown whenever it changes. */
  bidCount: number
}

export interface Debt {
  debtorId: string
  /** null = the bank. */
  creditorId: string | null
  amount: number
}

export interface TradeSide {
  cash: number
  tiles: number[]
  jailCards: number
}

export interface TradeOffer {
  id: string
  fromId: string
  toId: string
  /** What the proposer hands over. */
  give: TradeSide
  /** What the proposer gets back. */
  receive: TradeSide
  /** The receiver has asked for these other terms, so now the proposer is the one to answer. The sides stay the same. */
  isCounter?: true
}

// ---------- Game ----------

export interface HouseRules {
  /** Deal 2 random streets to everyone at the start. */
  speedMode: boolean
  /** Taxes and fines pile up on Free Parking. */
  freeParkingJackpot: boolean
  /** Landing exactly on GO pays double. */
  doubleGoBonus: boolean
  startingCash: 2000 | 3000 | 5000
  /**
   * After this many seconds, the richest player wins; null together with `survivalMode`.
   * The clock itself runs outside of the engine.
   */
  matchDurationSec: 900 | 1200 | 1800 | null
  /** Played until a single player is not bankrupt: neither the clock nor three colors end the game. */
  survivalMode: boolean
}

/** Three colors in one hand, nobody else left, or the most assets when the clock ran out. */
export type EndReason = 'TRIPLE_MONOPOLY' | 'BANKRUPTCY' | 'TIME_UP'

/** Something the whole table should hear about. Amounts are positive, except where a sign is mentioned. */
export type GameEvent = { playerId: string } & (
  | { kind: 'START' | 'JAIL' | 'FREED' | 'BANKRUPT' }
  | { kind: 'ROLL'; dice: [number, number] }
  | { kind: 'GO' | 'JACKPOT'; amount: number }
  /** `amount` is signed: what the card does to the cash of whoever drew it. */
  | { kind: 'CARD'; cardId: string; amount: number }
  | { kind: 'TAX' | 'MORTGAGE' | 'UNMORTGAGE'; tile: number; amount: number }
  | { kind: 'RENT' | 'BUYOUT'; tile: number; toId: string; amount: number }
  /** `level` is the one the tile is at from now on. */
  | { kind: 'BUY' | 'BUILD' | 'SELL'; tile: number; level: Level; amount: number }
  | { kind: 'UNSOLD' | 'FESTIVAL' | 'BLACKOUT'; tile: number }
  | { kind: 'TRADE'; toId: string }
  | { kind: 'MONOPOLY'; group: ColorGroup }
  /** The host has changed the game from the dashboard. */
  | { kind: 'ADMIN'; action: AdminAction['type'] }
)

export interface GameState {
  phase: Phase
  hostId: string
  rules: HouseRules
  players: Player[]
  currentPlayerIndex: number
  /** Counts player turns, starting at 1. */
  turn: number
  dice: [number, number] | null
  doublesCount: number
  /** The current player still has a roll to make this turn. */
  canRoll: boolean
  /** Signed number of tiles the current player is about to move. */
  pendingSteps: number | null
  /** The decision the current player owes during ACTION. */
  choice: 'BUY' | 'UPGRADE' | 'BUYOUT' | 'FESTIVAL' | 'BLACKOUT' | null
  /** Keyed by board index; ownable tiles only. */
  properties: Record<number, PropertyState>
  auction: AuctionState | null
  /** Unpaid debts, settled in order. The first debtor may not be the current player. */
  debts: Debt[]
  trade: TradeOffer | null
  tradesThisTurn: number
  /** Cards not drawn yet. Unordered, so syncing the state never reveals the next card. */
  decks: Record<DeckKind, string[]>
  lastCard: { playerId: string; cardId: string } | null
  /** Free Parking pot; stays 0 when the house rule is off. */
  jackpot: number
  /** Everybody who went bankrupt, the first one first. */
  eliminatedOrder: string[]
  winnerId: string | null
  endReason: EndReason | null
  /** What the latest action led to, in order. */
  news: GameEvent[]
  /** What the next roll is going to show, whoever makes it. */
  riggedDice?: [number, number] | null
  /** Keeps it that way for every roll from now on. */
  riggedDiceLock?: boolean
  /** Without the lock: for how many rolls. */
  riggedRolls?: number
  /** The host has changed something from the dashboard, so nobody can say who would have won. */
  isTampered?: boolean
}

export type GameAction = { playerId: string } & (
  | {
      type:
        | 'START_GAME'
        | 'ROLL_DICE'
        | 'FINISH_MOVE'
        | 'DECLINE_BUY'
        | 'SKIP_UPGRADE'
        | 'BUYOUT_PROPERTY'
        | 'DECLINE_BUYOUT'
        | 'PASS_BID'
        | 'PAY_JAIL_FINE'
        | 'USE_JAIL_CARD'
        | 'DECLARE_BANKRUPTCY'
        | 'END_TURN'
        | 'END_BY_TIMEOUT'
    }
  | {
      type:
        | 'BUILD_HOUSE'
        | 'SELL_HOUSE'
        | 'MORTGAGE'
        | 'UNMORTGAGE'
        | 'APPLY_FESTIVAL'
        | 'APPLY_BLACKOUT'
      tile: number
    }
  /** `level` builds a small house or a villa right away, for a surcharge. */
  | { type: 'BUY_PROPERTY'; level?: 0 | 1 | 2 }
  | { type: 'PLACE_BID'; amount: number }
  /** `bidCount` is the one the countdown ran for, so a last-second bid beats a stale timer. */
  | { type: 'RESOLVE_AUCTION'; bidCount: number }
  | { type: 'PROPOSE_TRADE'; toId: string; give: TradeSide; receive: TradeSide }
  /** `tradeId` is the offer the player actually saw. The proposer may send accept: false to withdraw. */
  | { type: 'RESPOND_TRADE'; tradeId: string; accept: boolean }
  /** Other terms instead of an answer. Both sides are seen from whoever sends this. */
  | { type: 'COUNTER_TRADE'; tradeId: string; give: TradeSide; receive: TradeSide }
)

export type AdminPreset = 'MID_GAME' | 'RESET_BOARD'

/**
 * What the host may do to the game from the dashboard. Kept apart from `GameAction`, the moves that
 * arrive from other computers: `applyAction` does not know any of these. See adminActions.ts.
 */
export type AdminAction = {
  /** Leaves out the line that tells the table about it. What follows from it is still news. */
  silent?: boolean
} & (
  | { type: 'ADMIN_RIG_DICE'; dice: [number, number] | null; lock?: boolean; rolls?: number }
  /** Either the exact amount, or what to add to it. */
  | { type: 'ADMIN_SET_CASH'; playerId: string; amount?: number; delta?: number }
  /** `triggerLanding` also gives them the turn, because only the player on turn can decide about a tile. */
  | { type: 'ADMIN_TELEPORT'; playerId: string; tileId: number; triggerLanding: boolean }
  /** Whatever is left out stays the way it is. */
  | {
      type: 'ADMIN_SET_PROPERTY'
      tileId: number
      ownerId?: string | null
      level?: Level
      mortgaged?: boolean
      festival?: boolean
      blackout?: boolean
    }
  | { type: 'ADMIN_GRANT_MONOPOLY'; playerId: string; groups: ColorGroup[] }
  | { type: 'ADMIN_SET_JAIL'; playerId: string; inJail?: boolean; getOutOfJailCards?: number }
  /** Gives them the turn as well. */
  | { type: 'ADMIN_TRIGGER_CARD'; playerId: string; deck: DeckKind; cardId: string }
  /** Takes the cash of whoever could simply pay. */
  | { type: 'ADMIN_FORCE_DEBT'; playerId: string; amount: number }
  | { type: 'ADMIN_FORCE_BANKRUPT'; playerId: string }
  /** To the next player unless somebody is named. */
  | { type: 'ADMIN_FORCE_NEXT_TURN'; targetPlayerId?: string }
  | { type: 'ADMIN_APPLY_PRESET'; preset: AdminPreset }
  /** Straight from a text that somebody has pasted, so it can be anything. */
  | { type: 'ADMIN_LOAD_STATE'; state: unknown }
)
