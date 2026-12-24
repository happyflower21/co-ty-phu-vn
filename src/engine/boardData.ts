import type { ColorGroup, OwnableTile, StreetTile, Tile } from './types'

const HOUSE_COST: Record<ColorGroup, number> = {
  BROWN: 500,
  LIGHT_BLUE: 500,
  PINK: 1000,
  ORANGE: 1000,
  RED: 1500,
  YELLOW: 1500,
  GREEN: 2000,
  DARK_BLUE: 2000,
}

const street = (
  name: string,
  group: ColorGroup,
  price: number,
  rents: StreetTile['rents'],
): StreetTile => ({ kind: 'STREET', name, group, price, rents, houseCost: HOUSE_COST[group] })

/** The 40 tiles in walking order; the array index is the board position. */
export const BOARD: readonly Tile[] = [
  /* 0 */ { kind: 'GO', name: 'Xuất Phát' },
  /* 1 */ street('Lào Cai', 'BROWN', 600, [20, 100, 300, 900, 1600, 2500]),
  /* 2 */ { kind: 'FORTUNE', name: 'Khí Vận' },
  /* 3 */ street('Hà Giang', 'BROWN', 600, [40, 200, 600, 1800, 3200, 4500]),
  /* 4 */ { kind: 'TAX', name: 'Thuế Thu Nhập', amount: 2000 },
  /* 5 */ { kind: 'STATION', name: 'Ga Hà Nội', price: 2000 },
  /* 6 */ street('Ninh Bình', 'LIGHT_BLUE', 1000, [60, 300, 900, 2700, 4000, 5500]),
  /* 7 */ { kind: 'CHANCE', name: 'Cơ Hội' },
  /* 8 */ street('Hạ Long', 'LIGHT_BLUE', 1000, [60, 300, 900, 2700, 4000, 5500]),
  /* 9 */ street('Hải Phòng', 'LIGHT_BLUE', 1200, [80, 400, 1000, 3000, 4500, 6000]),

  /* 10 */ { kind: 'JAIL', name: 'Thăm Tù / Trong Tù' },
  /* 11 */ street('Huế', 'PINK', 1400, [100, 500, 1500, 4500, 6250, 7500]),
  /* 12 */ { kind: 'UTILITY', name: 'Điện lực EVN', price: 1500 },
  /* 13 */ street('Hội An', 'PINK', 1400, [100, 500, 1500, 4500, 6250, 7500]),
  /* 14 */ street('Đà Nẵng', 'PINK', 1600, [120, 600, 1800, 5000, 7000, 9000]),
  /* 15 */ { kind: 'STATION', name: 'Sân bay Nội Bài', price: 2000 },
  /* 16 */ street('Quy Nhơn', 'ORANGE', 1800, [140, 700, 2000, 5500, 7500, 9500]),
  /* 17 */ { kind: 'FORTUNE', name: 'Khí Vận' },
  /* 18 */ street('Nha Trang', 'ORANGE', 1800, [140, 700, 2000, 5500, 7500, 9500]),
  /* 19 */ street('Đà Lạt', 'ORANGE', 2000, [160, 800, 2200, 6000, 8000, 10000]),

  /* 20 */ { kind: 'FREE_PARKING', name: 'Đỗ Xe Miễn Phí' },
  /* 21 */ street('Cần Thơ', 'RED', 2200, [180, 900, 2500, 7000, 8750, 10500]),
  /* 22 */ { kind: 'CHANCE', name: 'Cơ Hội' },
  /* 23 */ street('Vũng Tàu', 'RED', 2200, [180, 900, 2500, 7000, 8750, 10500]),
  /* 24 */ street('Phú Quốc', 'RED', 2400, [200, 1000, 3000, 7500, 9250, 11000]),
  /* 25 */ { kind: 'STATION', name: 'Ga Sài Gòn', price: 2000 },
  /* 26 */ street('Thủ Đức', 'YELLOW', 2600, [220, 1100, 3300, 8000, 9750, 11500]),
  /* 27 */ street('Thảo Điền', 'YELLOW', 2600, [220, 1100, 3300, 8000, 9750, 11500]),
  /* 28 */ { kind: 'UTILITY', name: 'Cấp nước & Viễn thông', price: 1500 },
  /* 29 */ street('Cầu Giấy', 'YELLOW', 2800, [240, 1200, 3600, 8500, 10250, 12000]),

  /* 30 */ { kind: 'GO_TO_JAIL', name: 'Vào Tù' },
  /* 31 */ street('Tây Hồ', 'GREEN', 3000, [260, 1300, 3900, 9000, 11000, 12750]),
  /* 32 */ street('Phố đi bộ Nguyễn Huệ', 'GREEN', 3000, [260, 1300, 3900, 9000, 11000, 12750]),
  /* 33 */ { kind: 'FORTUNE', name: 'Khí Vận' },
  /* 34 */ street('Chợ Bến Thành', 'GREEN', 3200, [280, 1500, 4500, 10000, 12000, 14000]),
  /* 35 */ { kind: 'STATION', name: 'Sân bay Tân Sơn Nhất', price: 2000 },
  /* 36 */ { kind: 'CHANCE', name: 'Cơ Hội' },
  /* 37 */ street('Hồ Hoàn Kiếm', 'DARK_BLUE', 3500, [350, 1750, 5000, 11000, 13000, 15000]),
  /* 38 */ { kind: 'TAX', name: 'Thuế Xa Xỉ', amount: 1000 },
  /* 39 */ street('Landmark 81', 'DARK_BLUE', 4000, [500, 2000, 6000, 14000, 17000, 20000]),
]

export const JAIL_TILE = 10

/** Rent for owning 1, 2, 3, 4 stations. */
export const STATION_RENTS = [250, 500, 1000, 2000] as const

/** Rent per dice pip for owning 1 or 2 utilities. */
export const UTILITY_RENTS = [40, 100] as const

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
