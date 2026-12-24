import { BOARD } from '../engine/boardData'
import type { ColorGroup } from '../engine/types'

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

/** Tiles that belong to no color get one from their drawing: iron for the stations, zinc for the companies. */
export function inkOf(index: number): string {
  const tile = BOARD[index]
  return tile.kind === 'STREET' ? GROUP_INK[tile.group] : tile.kind === 'STATION' ? '#47290f' : '#8a9a93'
}

/** By seat: whatever the player owns on the board, and the edge of their card. */
export const SEAT_INK = ['#c0392b', '#2368ab', '#2f8f4e', '#e0941b'] as const

/** 600 -> 600k, 1500 -> 1.5M */
export const money = (amount: number): string => (amount >= 1000 ? `${amount / 1000}M` : `${amount}k`)
