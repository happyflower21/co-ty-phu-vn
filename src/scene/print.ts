import { BOARD } from '../engine/boardData'
import { getRent } from '../engine/reducer'
import type { ColorGroup, DeckKind, DiceSet, GameState, Token } from '../engine/types'

// What the printed board and the panels around it have in common.

export const GROUP_NAMES: Record<ColorGroup, string> = {
  BROWN: 'Nâu',
  LIGHT_BLUE: 'Xanh nhạt',
  PINK: 'Hồng',
  ORANGE: 'Cam',
  RED: 'Đỏ',
  YELLOW: 'Vàng',
  GREEN: 'Xanh lá',
  DARK_BLUE: 'Xanh đậm',
}

/** Offset inks: warm and slightly muted, yet easy to tell apart. */
export const GROUP_INK: Record<ColorGroup, string> = {
  BROWN: '#8b5b3e',
  LIGHT_BLUE: '#86c1d3',
  PINK: '#d5779b',
  ORANGE: '#e2893a',
  RED: '#c53f30',
  YELLOW: '#efc23f',
  GREEN: '#3f8f5b',
  DARK_BLUE: '#2b5799',
}

/** Backs of the two decks. Dark enough for small print in paper color. */
export const DECK_INK: Record<DeckKind, string> = { CHANCE: '#bb4723', FORTUNE: '#2c7a68' }

/** For signs that nobody likes to see. */
export const WARNING_INK = '#b8311f'

/** Tiles that belong to no color get one from their drawing: iron for the stations, zinc for the companies. */
export function inkOf(index: number): string {
  const tile = BOARD[index]
  return tile.kind === 'STREET' ? GROUP_INK[tile.group] : tile.kind === 'STATION' ? '#47290f' : '#8a9a93'
}

export interface TokenInk {
  primary: string
  /** Paper of the tiles that the player owns. */
  tileTint: string
  /** Glazed roof tiles. */
  roof: string
  /** Trims next to `primary`. */
  accent: string
}

/** Everything a player owns is in the colors of the figure they play with, which nobody else at the table has. */
export const TOKEN_INK: Record<Token, TokenInk> = {
  ROBOT: { primary: '#d96b27', tileTint: '#f9dfcc', roof: '#e0732c', accent: '#f0dcaa' },
  CUB: { primary: '#c9332b', tileTint: '#f6d6d3', roof: '#cc372e', accent: '#f6ead0' },
  PHO: { primary: '#2469b3', tileTint: '#d4e6f7', roof: '#2c74c2', accent: '#fbf7ec' },
  PHIN: { primary: '#633c22', tileTint: '#e8d8c8', roof: '#744827', accent: '#f7f1e5' },
  DRAGON: { primary: '#d4941a', tileTint: '#f8e9c2', roof: '#e3a326', accent: '#fff3cf' },
  CYCLO: { primary: '#1f8a70', tileTint: '#cfefe6', roof: '#249a7d', accent: '#f0e0bb' },
}

export const TOKEN_NAMES: Record<Token, string> = {
  ROBOT: 'Robot Nón Lá',
  CUB: 'Xe Cub Đỏ',
  PHO: 'Bát Phở',
  PHIN: 'Phin Cà Phê',
  DRAGON: 'Rồng Con Đồng',
  CYCLO: 'Xích Lô',
}

interface DiceLook {
  name: string
  /** What sets it apart from the others in the wardrobe. */
  badge?: string
  /** What it is made of, and what a throw of it stirs up and sounds like. */
  made: string
  effects: string
  face: string
  pip: string
  rim?: string
}

/** Drawn around 0 0 on a face from -50 to 50: the free panel of the ceramic ones, and a petal of the blossom in the wooden ones. */
export const DICE_SHAPES = {
  panel: 'M-25-37.4C-8-36.8 8-37.8 25-37.2C26-31.4 31.6-26 37.3-25C36.8-8 37.8 8 37.2 25C31.4 26 26 31.4 25 37.3C8 36.8-8 37.8-25 37.2C-26 31.6-31.6 26-37.3 25C-36.8 8-37.8-8-37.2-25C-31.4-26-26-31.4-25-37.4z',
  petal: 'M0-4C-6-7-13.4-13-12-20.4C-11-26-4.4-28.4 0-24.6C4.4-28.4 11-26 12-20.4C13.4-13 6-7 0-4z',
}

/** The four sets of dice that players can choose from. */
export const DICE_LOOKS: Record<DiceSet, DiceLook> = {
  CREAM: {
    name: 'Ngà Cổ Điển',
    made: 'Sứ ngà mờ, chấm mực, mặt 1 đỏ viền hoa.',
    effects: 'vòng bụi mịn, vệt sáng lướt qua cạnh, tiếng gỗ quen tai.',
    ...{ face: '#fbf1d9', pip: '#231812' },
  },
  CERAMIC: {
    name: 'Gốm Lam Bát Tràng',
    made: 'Men rạn vẽ lam bằng tay, cành lá quấn quanh cạnh, mặt 1 hoa sen.',
    effects: 'nét bút lam cuốn theo vòng xoay, gợn sóng lam ngọc, ánh men lướt qua mặt, tiếng gốm trong.',
    ...{ face: '#1e4480', pip: '#1d4790' },
  },
  WOOD: {
    name: 'Gỗ Trắc Sơn Mài',
    made: 'Gỗ trắc đánh bóng, chấm khảm xà cừ, góc bịt đồng, mặt 1 hoa mai.',
    effects: 'sợi chỉ vàng và xà cừ cuốn theo vòng xoay, tia nắng quét chéo, bụi vàng nổi quanh đĩa, tiếng gỗ trầm chắc.',
    ...{ face: '#5b1e12', pip: '#ece6d6', rim: '#c9973f' },
  },
  DRAGON: {
    name: '★ Rồng Vàng Hoàng Gia',
    badge: '★ Đặc biệt · Full hiệu ứng',
    made: 'Vàng đồng cổ vân vảy rồng, góc đỏ son, chấm hồng ngọc, mặt 1 trống đồng.',
    effects: 'dải vàng son cuốn theo vòng xoay, hào quang vàng đỏ, sóng đồng, ánh kim chạy dọc cạnh, tiếng kim loại ấm. Đổ đôi bừng tia sáng và bụi vàng, từ 10 điểm có trống hội.',
    ...{ face: '#cf9b3f', pip: '#c81f1a', rim: '#f7da8e' },
  },
}

/** The table and the frame of the board, which everyone chooses for their own screen only. */
export const ARENA_NAMES = {
  OAK: 'Gỗ Sồi Cổ Điển',
  CEMENT: 'Gạch Bông Sài Gòn',
  CERAMIC: 'Gốm Lam Bát Tràng',
  BROCADE: 'Thổ Cẩm Tây Bắc',
} as const
export type Arena = keyof typeof ARENA_NAMES
export const ARENAS = Object.keys(ARENA_NAMES) as Arena[]

/** 600 -> 600k, 1500 -> 1.5M */
export const money = (amount: number): string => (amount >= 1000 ? `${amount / 1000}M` : `${amount}k`)

/** The tiles that a player can pick on the board now. If it is for money: whether a house goes, or the whole tile. */
export type Picks = ReadonlyMap<number, { isSale: boolean; gain: string } | null>

/** How a tile is printed once it belongs to somebody. */
export interface Face {
  owner: Token
  /** What a visitor pays there at the moment. */
  rent: string
  state: 'OPEN' | 'FESTIVAL' | 'BLACKOUT' | 'MORTGAGED'
}

export function faceOf(state: GameState, index: number): Face | null {
  const { ownerId, mortgaged, festivalUntil, blackoutUntil } = state.properties[index]
  const owner = state.players.find(({ id }) => id === ownerId)
  if (!owner) return null
  // A company charges by the pips of the roll, so its tile says what a single one costs.
  const rent = getRent({ ...state, dice: [1, 0] }, index)
  const unit = BOARD[index].kind === 'UTILITY' ? '/nút' : ''
  const [isDark, hasFestival] = [blackoutUntil >= state.turn, festivalUntil >= state.turn]
  return {
    owner: owner.token,
    rent: rent === 0 ? '0' : money(rent) + unit,
    state: mortgaged ? 'MORTGAGED' : isDark ? 'BLACKOUT' : hasFestival ? 'FESTIVAL' : 'OPEN',
  }
}
