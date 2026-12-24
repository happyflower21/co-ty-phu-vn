import type { ColorGroup, OwnableTile, StreetTile, Tile } from './types'

const GROUPS: Record<ColorGroup, Pick<StreetTile, 'buildCosts' | 'rents'>> = {
  BROWN: { buildCosts: [40, 60, 100], rents: [15, 50, 120, 240] },
  LIGHT_BLUE: { buildCosts: [60, 90, 140], rents: [25, 80, 180, 340] },
  PINK: { buildCosts: [80, 120, 190], rents: [35, 110, 250, 460] },
  ORANGE: { buildCosts: [110, 160, 240], rents: [45, 150, 330, 600] },
  RED: { buildCosts: [140, 200, 300], rents: [60, 200, 420, 760] },
  YELLOW: { buildCosts: [170, 250, 380], rents: [75, 250, 540, 950] },
  GREEN: { buildCosts: [220, 320, 480], rents: [95, 320, 680, 1200] },
  DARK_BLUE: { buildCosts: [280, 420, 650], rents: [130, 420, 900, 1600] },
}

/** The most expensive street of a group brings in a little more than the others. */
const street = (
  name: string,
  group: ColorGroup,
  price: number,
  rents: StreetTile['rents'] = GROUPS[group].rents,
): StreetTile => ({ kind: 'STREET', name, group, price, rents, buildCosts: GROUPS[group].buildCosts })

/** The 40 tiles in walking order; the array index is the board position. */
export const BOARD: readonly Tile[] = [
  /* 0 */ { kind: 'GO', name: 'Xuất Phát' },
  /* 1 */ street('Lào Cai', 'BROWN', 60),
  /* 2 */ { kind: 'FORTUNE', name: 'Khí Vận' },
  /* 3 */ street('Hà Giang', 'BROWN', 80, [20, 60, 130, 270]),
  /* 4 */ { kind: 'TAX', name: 'Thuế Thu Nhập', amount: 200 },
  /* 5 */ { kind: 'STATION', name: 'Ga Hà Nội', price: 200 },
  /* 6 */ street('Ninh Bình', 'LIGHT_BLUE', 100),
  /* 7 */ { kind: 'CHANCE', name: 'Cơ Hội' },
  /* 8 */ street('Hạ Long', 'LIGHT_BLUE', 100),
  /* 9 */ street('Hải Phòng', 'LIGHT_BLUE', 120, [30, 90, 200, 380]),

  /* 10 */ { kind: 'JAIL', name: 'Thăm Tù / Trong Tù' },
  /* 11 */ street('Huế', 'PINK', 140),
  /* 12 */ { kind: 'UTILITY', name: 'Điện lực EVN', price: 180 },
  /* 13 */ street('Hội An', 'PINK', 140),
  /* 14 */ street('Đà Nẵng', 'PINK', 160, [40, 120, 280, 520]),
  /* 15 */ { kind: 'STATION', name: 'Sân bay Nội Bài', price: 200 },
  /* 16 */ street('Quy Nhơn', 'ORANGE', 180),
  /* 17 */ { kind: 'FORTUNE', name: 'Khí Vận' },
  /* 18 */ street('Nha Trang', 'ORANGE', 180),
  /* 19 */ street('Đà Lạt', 'ORANGE', 200, [50, 170, 370, 670]),

  /* 20 */ { kind: 'FREE_PARKING', name: 'Đỗ Xe Miễn Phí' },
  /* 21 */ street('Cần Thơ', 'RED', 220),
  /* 22 */ { kind: 'CHANCE', name: 'Cơ Hội' },
  /* 23 */ street('Vũng Tàu', 'RED', 220),
  /* 24 */ street('Phú Quốc', 'RED', 250, [70, 220, 470, 850]),
  /* 25 */ { kind: 'STATION', name: 'Ga Sài Gòn', price: 200 },
  /* 26 */ street('Thủ Đức', 'YELLOW', 270),
  /* 27 */ street('Thảo Điền', 'YELLOW', 270),
  /* 28 */ { kind: 'UTILITY', name: 'Cấp nước & Viễn thông', price: 180 },
  /* 29 */ street('Cầu Giấy', 'YELLOW', 300, [80, 280, 600, 1060]),

  /* 30 */ { kind: 'GO_TO_JAIL', name: 'Vào Tù' },
  /* 31 */ street('Tây Hồ', 'GREEN', 340),
  /* 32 */ street('Phố đi bộ Nguyễn Huệ', 'GREEN', 340),
  /* 33 */ { kind: 'FORTUNE', name: 'Khí Vận' },
  /* 34 */ street('Chợ Bến Thành', 'GREEN', 380, [110, 360, 760, 1340]),
  /* 35 */ { kind: 'STATION', name: 'Sân bay Tân Sơn Nhất', price: 200 },
  /* 36 */ { kind: 'CHANCE', name: 'Cơ Hội' },
  /* 37 */ street('Hồ Hoàn Kiếm', 'DARK_BLUE', 450),
  /* 38 */ { kind: 'TAX', name: 'Thuế Xa Xỉ', amount: 150 },
  /* 39 */ street('Landmark 81', 'DARK_BLUE', 550, [150, 470, 1010, 1790]),
]

export const JAIL_TILE = 10

/** Rent for owning 1, 2, 3, 4 stations. */
export const STATION_RENTS = [50, 100, 200, 400] as const

/** Rent per dice pip for owning 1 or 2 utilities. */
export const UTILITY_RENTS = [15, 35] as const

const isOwnable = (tile: Tile): tile is OwnableTile => 'price' in tile

export const OWNABLE_TILES: readonly number[] = BOARD.flatMap((tile, i) => (isOwnable(tile) ? [i] : []))

/** The tile at `index` as a deed; only call it for ownable tiles. */
export const deedAt = (index: number): OwnableTile => BOARD[index] as OwnableTile

/** Every tile bought as a set with this one: its color group, all stations, or both utilities. */
export function setOf(index: number): number[] {
  const deed = deedAt(index)
  return OWNABLE_TILES.filter((i) => {
    const other = deedAt(i)
    return deed.kind === 'STREET'
      ? other.kind === 'STREET' && other.group === deed.group
      : other.kind === deed.kind
  })
}
