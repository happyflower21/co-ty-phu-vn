import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { BOARD, JAIL_TILE, OWNABLE_TILES } from '../engine/boardData'
import { getRent } from '../engine/reducer'
import type { GameState, Player } from '../engine/types'
import { DICE_MS, SPOTLIGHT_MS } from '../network/pace'
import { money } from './print'

// Where things are and how they move, as plain numbers: nothing here needs a browser, so all of it is
// covered by tests. One unit is the width of a side tile.

export const TILE_DEPTH = 1.6
/** From the middle of the board to where the tiles begin, and to where they end. */
export const SEA_HALF = 4.5
export const BOARD_HALF = SEA_HALF + TILE_DEPTH
/** Turns the square board into a diamond with Xuất Phát at six o'clock. */
export const BOARD_YAW = -Math.PI / 4
/**
 * The bands of a side tile, by their distance from its inner edge: what it costs, the color of its group, its
 * name, and the ground for buildings. Those stand at the outer edge, so low that they never hide what is printed.
 */
export const BANDS = { price: [0, 0.43], group: [0.43, 0.53], name: [0.53, 1.04], site: [1.04, TILE_DEPTH] } as const

export interface Point {
  x: number
  z: number
}

/**
 * Where the clock of the match stands, as seen upright in the default view: at the inner corner of Đỗ Xe Miễn Phí,
 * as close to it as the prices next to it allow, which it must not hide.
 */
export const CLOCK: Point = { x: 0, z: -3.75 }

export interface TileSpot extends Point {
  /** Turn that makes the tile readable: never more than 45° off in the default view. */
  yaw: number
  /** Where the inner edge is for someone reading the tile: above the text (-1) or below it (1). */
  inner: -1 | 1
  isCorner: boolean
}

export function spotOf(index: number): TileSpot {
  const side = Math.floor(index / 10)
  const step = index % 10
  const isCorner = step === 0
  const middle = SEA_HALF + TILE_DEPTH / 2
  const along = isCorner ? middle : SEA_HALF + 0.5 - step
  const [x, z] = [
    [along, middle],
    [-middle, along],
    [-along, -middle],
    [middle, -along],
  ][side]
  return {
    x,
    z,
    yaw: isCorner ? -BOARD_YAW : side % 2 ? Math.PI / 2 : 0,
    inner: side === 0 || side === 3 ? -1 : 1,
    isCorner,
  }
}

/** A point on a tile as its reader sees it: right and down from its middle. */
export const onTile = ({ x, z, yaw }: TileSpot, right: number, down: number): Point => ({
  x: x + right * Math.cos(yaw) + down * Math.sin(yaw),
  z: z - right * Math.sin(yaw) + down * Math.cos(yaw),
})

/** The tile under a point of the board, or null for the sea and the frame. */
export function tileAt({ x, z }: Point): number | null {
  const [ax, az] = [Math.abs(x), Math.abs(z)]
  if (Math.max(ax, az) > BOARD_HALF || Math.max(ax, az) <= SEA_HALF) return null
  if (Math.min(ax, az) > SEA_HALF) return z > 0 ? (x > 0 ? 0 : 10) : x < 0 ? 20 : 30
  const step = (along: number) => MathUtils.clamp(Math.round(SEA_HALF + 0.5 - along), 1, 9)
  if (az > ax) return z > 0 ? step(x) : 20 + step(-x)
  return x < 0 ? 10 + step(z) : 30 + step(-z)
}

/** Which of five models shows a building: land, house, villa, hotel, or the tower that Landmark 81 is named after. */
export const lookOf = (tile: number, level: number): number => (level === 3 && tile === BOARD.length - 1 ? 4 : level)

// ---------- Standing on a tile ----------

type Offset = readonly [right: number, down: number]

const CROWD: readonly (readonly Offset[])[] = [
  [[0, 0]],
  [[-0.25, 0], [0.25, 0]],
  [[-0.25, -0.25], [0.25, -0.25], [0, 0.26]],
  [[-0.25, -0.26], [0.25, -0.26], [-0.25, 0.26], [0.25, 0.26]],
]
/** Corners are read diagonally, so a crowd that follows their edges forms a diamond. */
const CORNER_CROWD: readonly (readonly Offset[])[] = [
  [[0, 0]],
  [[-0.26, 0], [0.26, 0]],
  [[-0.3, 0], [0.3, 0], [0, 0.38]],
  [[0, -0.34], [-0.34, 0], [0.34, 0], [0, 0.34]],
]
/** The cell fills the inner corner of the jail tile. It stands square to the tile, not to its reader. */
export const CELL_SIZE = 1.1
export const CELL: Offset = [(TILE_DEPTH - CELL_SIZE) / Math.SQRT2 - 0.03, 0]
/** Visitors keep to the path along the two outer edges, and as long as there is room, off its name in the lower one. */
const VISITORS: readonly Offset[] = [[-0.52, -0.3], [-0.14, -0.68], [-0.02, 0.8], [-0.39, 0.43]]
/** As far apart as the bars around them allow. */
const INMATES: readonly Offset[] = [[-0.32, 0], [0.32, 0], [0, 0.32], [0, -0.32]]

type Seated = Pick<Player, 'position' | 'inJail' | 'bankrupt'>

/** Where the figure of `players[seat]` rests, next to everybody else on the same tile. */
export function standingSpot(players: readonly Seated[], seat: number): Point {
  const { position, inJail } = players[seat]
  const isNeighbour = (p: Seated) => p.position === position && p.inJail === inJail && !p.bankrupt
  const rank = players.slice(0, seat).filter(isNeighbour).length
  const count = Math.min(Math.max(players.filter(isNeighbour).length, 1), CROWD.length)
  const spot = spotOf(position)
  if (inJail) {
    const [right, down] = count > 1 ? INMATES[rank % INMATES.length] : [0, 0]
    return onTile(spot, CELL[0] + right, CELL[1] + down)
  }
  if (position === JAIL_TILE) return onTile(spot, ...VISITORS[rank % VISITORS.length])
  const crowd = (spot.isCorner ? CORNER_CROWD : CROWD)[count - 1]
  const [right, down] = crowd[rank % crowd.length]
  // Corners carry their building at the back. On side tiles, one row fits between the name and the sea.
  return onTile(spot, right, down + (spot.isCorner ? 0.4 : spot.inner * (count > 2 ? 0.33 : 0.58)))
}

// ---------- Moving ----------

const HOP_MS = 290
/** Between the end of a throw or a card and the first hop: time to see where it leads. */
export const AIM_MS = 250
/** A card can send a figure almost once around the board, which must not take forever. */
const LONGEST_WALK_MS = 4200

export interface Walk {
  /** Only a roll throws the dice. The walk that a card asks for follows once everybody has read the card. */
  hasDice: boolean
  /** Until the first hop. */
  startMs: number
  /** The tiles stepped on, in order. */
  tiles: number[]
  hopMs: number
  totalMs: number
}

/** What everyone's table has to show before the current move is over, or null when nobody is moving. */
export function walkOf(state: GameState): Walk | null {
  const { pendingSteps, lastCard } = state
  if (state.phase !== 'MOVING' || pendingSteps === null) return null
  const { position } = state.players[state.currentPlayerIndex]
  const count = Math.abs(pendingSteps)
  const tiles = Array.from(
    { length: count },
    (_, i) => (position + Math.sign(pendingSteps) * (i + 1) + BOARD.length) % BOARD.length,
  )
  const hopMs = Math.min(HOP_MS, LONGEST_WALK_MS / Math.max(count, 1))
  // The engine clears the last card on every roll, so a card on the table means that it moves us.
  const hasDice = lastCard === null
  const startMs = (hasDice ? DICE_MS : SPOTLIGHT_MS) + AIM_MS
  return { hasDice, startMs, tiles, hopMs, totalMs: startMs + count * hopMs }
}

/** The same for as long as one walk lasts, also after the host has reloaded, and different for the next one. */
export function walkKey(state: GameState): string | null {
  const { position } = state.players[state.currentPlayerIndex]
  return walkOf(state) && `${rollKey(state)} ${position} ${state.pendingSteps}`
}

/** From here on, the rent hurts. */
const STEEP_RENT = 150

/** What the sign says above the place where the player on turn is about to come down, on foot or straight in jail. */
export function landingSign(state: GameState): { text: string; isPerilous: boolean; leadsToJail: boolean } {
  const { pendingSteps, properties } = state
  const { id } = state.players[state.currentPlayerIndex]
  const tile = walkOf(state)?.tiles.at(-1)
  if (tile === undefined) return { text: 'Vào Tù', isPerilous: true, leadsToJail: true }
  const place = BOARD[tile]
  if (place.kind === 'GO_TO_JAIL') return { text: place.name, isPerilous: true, leadsToJail: true }
  const isOthers = OWNABLE_TILES.includes(tile) && ![null, id].includes(properties[tile].ownerId)
  const toll = place.kind === 'TAX' ? place.amount : isOthers ? getRent(state, tile) : 0
  if (place.kind === 'TAX' || toll >= STEEP_RENT) return { text: `${place.name} · -${money(toll)}`, isPerilous: true, leadsToJail: false }
  const name = tile === JAIL_TILE ? 'Thăm Tù' : place.name
  return { text: `${pendingSteps! < 0 ? '−' : '+'}${Math.abs(pendingSteps!)} · ${name}`, isPerilous: false, leadsToJail: false }
}

/**
 * Different for any two rolls of a game: a second roll within a turn follows a double. Null until the
 * first roll of a turn, because the state keeps the dice of the turn before.
 */
export const rollKey = ({ turn, doublesCount, canRoll, dice }: GameState): string | null =>
  dice && (doublesCount > 0 || !canRoll) ? `${turn} ${doublesCount} ${dice.join(' ')}` : null

// ---------- Dice ----------

/** Faces of a die at rest, by axis. Opposite faces add up to seven. */
export const DIE_FACES: readonly { value: number; normal: readonly [number, number, number] }[] = [
  { value: 1, normal: [0, 1, 0] },
  { value: 6, normal: [0, -1, 0] },
  { value: 2, normal: [0, 0, 1] },
  { value: 5, normal: [0, 0, -1] },
  { value: 3, normal: [1, 0, 0] },
  { value: 4, normal: [-1, 0, 0] },
]

/** Turn around x and z that brings a value to the top. */
export const DIE_TURNS: Record<number, readonly [x: number, z: number]> = {
  1: [0, 0],
  2: [-Math.PI / 2, 0],
  3: [0, Math.PI / 2],
  4: [0, -Math.PI / 2],
  5: [Math.PI / 2, 0],
  6: [Math.PI, 0],
}

// ---------- Camera ----------

/** Pixels that panels cover along each edge of the screen. */
export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface Framing {
  distance: number
  /** How far the picture has to slide, in pixels, to be centred between the panels. */
  shift: { x: number; y: number }
}

/**
 * The closest that a camera looking at the middle of the board can get with every point in view
 * between the panels. Moves the camera while it tries.
 */
export function frameBoard(
  camera: PerspectiveCamera,
  { theta, phi }: { theta: number; phi: number },
  points: readonly Vector3[],
  { width, height }: { width: number; height: number },
  insets: Insets,
): Framing {
  const room = {
    x: Math.max(width - insets.left - insets.right, 1),
    y: Math.max(height - insets.top - insets.bottom, 1),
  }
  const bounds = (distance: number) => {
    camera.position.setFromSphericalCoords(distance, phi, theta)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const seen = points.map((point) => point.clone().project(camera))
    const xs = seen.map(({ x }) => ((x + 1) / 2) * width)
    const ys = seen.map(({ y }) => ((1 - y) / 2) * height)
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
  }
  camera.clearViewOffset()
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  let [near, far] = [10, 400]
  for (let i = 0; i < 24; i++) {
    const distance = (near + far) / 2
    const { left, right, top, bottom } = bounds(distance)
    if (right - left <= room.x && bottom - top <= room.y) far = distance
    else near = distance
  }
  const { left, right, top, bottom } = bounds(far)
  return {
    distance: far,
    shift: {
      x: insets.left + room.x / 2 - (left + right) / 2,
      y: insets.top + room.y / 2 - (top + bottom) / 2,
    },
  }
}
