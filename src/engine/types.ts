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

/** Hổ báo, Cò đất, Chắc cốp. */
export type BotPersonality = 'AGGRESSIVE' | 'TRADER' | 'CAUTIOUS'

export interface Player {
  id: string
  name: string
  token: Token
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
}

/** What the lobby knows about a player before the game starts. */
export type Seat = Pick<Player, 'id' | 'name' | 'token' | 'bot'>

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
}

// ---------- Game ----------

export interface HouseRules {
  /** Deal 2 random streets to everyone at the start. */
  speedMode: boolean
  /** Taxes and fines pile up on Free Parking. */
  freeParkingJackpot: boolean
  /** Landing exactly on GO pays double. */
  doubleGoBonus: boolean
}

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
  choice: 'BUY' | 'UPGRADE' | 'FESTIVAL' | 'BLACKOUT' | null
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
  winnerId: string | null
}

export type GameAction = { playerId: string } & (
  | {
      type:
        | 'START_GAME'
        | 'ROLL_DICE'
        | 'FINISH_MOVE'
        | 'DECLINE_BUY'
        | 'SKIP_UPGRADE'
        | 'PASS_BID'
        | 'PAY_JAIL_FINE'
        | 'USE_JAIL_CARD'
        | 'DECLARE_BANKRUPTCY'
        | 'END_TURN'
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
)
