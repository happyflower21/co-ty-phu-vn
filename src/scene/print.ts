import { BOARD } from '../engine/boardData'
import type { ColorGroup, DeckKind, DiceSet, Token } from '../engine/types'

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

/** Tiles that belong to no color get one from their drawing: iron for the stations, zinc for the companies. */
export function inkOf(index: number): string {
  const tile = BOARD[index]
  return tile.kind === 'STREET' ? GROUP_INK[tile.group] : tile.kind === 'STATION' ? '#47290f' : '#8a9a93'
}

/** By seat: whatever the player owns on the board, and the edge of their card. */
export const SEAT_INK = ['#c0392b', '#2368ab', '#2f8f4e', '#e0941b'] as const

export const TOKEN_NAMES: Record<Token, string> = {
  ROBOT: 'Robot Nón Lá',
  CUB: 'Xe Cub Đỏ',
  PHO: 'Bát Phở',
  PHIN: 'Phin Cà Phê',
  DRAGON: 'Rồng Con Đồng',
  CYCLO: 'Xích Lô',
}

/** The four sets of dice that players can choose from. */
export const DICE_LOOKS: Record<DiceSet, { name: string; face: string; pip: string; one: string }> = {
  CREAM: { name: 'Kem Cổ Điển', face: '#fbf1d9', pip: '#231812', one: '#c1301f' },
  VERMILION: { name: 'Đỏ Son', face: '#bf2f1e', pip: '#fdf3dc', one: '#fdf3dc' },
  CERAMIC: { name: 'Lam Gốm', face: '#24539b', pip: '#f6f3e6', one: '#f6f3e6' },
  WOOD: { name: 'Gỗ Đậm', face: '#5a3721', pip: '#e7bd6c', one: '#e7bd6c' },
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
