import {
  BufferAttribute,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Shape,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BOARD } from '../engine/boardData'
import { modelOf } from './assetLoader'
import { BACK, cutSheet, FRONT, Kit, prune, roundedRect, sweptRoof, TOP, WALLS, type Vec } from './kit'
import { BOARD_HALF, BOARD_YAW, CELL, CELL_SIZE, onTile, SEA_HALF, spotOf, TILE_DEPTH } from './layout'
import { addNationalFlag, star } from './modelsBuilder'
import type { Paints } from './paints'
import { cardBack, namePlate, paintedSea, paperGrain, printedTiles, randomFrom, signboard } from './textures'
import {
  HA_NOI,
  HILLS,
  HOANG_SA,
  MAINLAND,
  onMap,
  PEAKS,
  PHU_QUOC,
  RIVERS,
  TRUONG_SA,
  type LonLat,
} from './vietnam'

/** Tops of the tiles are at zero; everything else is measured from there. */
export const SEA_Y = -0.05
const TABLE_Y = -0.62
const RAIL_HEIGHT = 0.78
/** Top of the wooden frame. */
export const RAIL_Y = TABLE_Y + RAIL_HEIGHT
const RAIL_WIDTH = 0.56
export const FRAME_HALF = BOARD_HALF + 0.14 + RAIL_WIDTH
/** The round lacquer tray that carries the board. */
export const TRAY_RADIUS = 10.1

interface Detail {
  pixelsPerTile: number
  /** On a turntable, instead of always lying the same way under the sun. */
  isTurning?: boolean
}

/** Everything that never changes during a game: tray, frame, tiles, map, decks, corners and gold. */
export function buildBoard(paints: Paints, { pixelsPerTile, isTurning }: Detail): Group {
  const board = new Group()
  board.rotation.y = BOARD_YAW

  const kit = new Kit()
  kit.withoutShadow(() => addTray(kit, paints))
  addFrame(kit, paints)
  addMap(kit, paints)
  addDecks(kit, paints)
  const corners = addCorners(kit, paints)
  addGold(kit, paints)
  board.add(kit.build(isTurning ? undefined : BOARD_YAW), ...corners)

  board.add(tiles(pixelsPerTile), sea(pixelsPerTile / 2), plates(), ...deckTops(), parkingSign(), ...cornerTargets())
  return board
}

const flat = (width: number, depth: number): BufferGeometry => new PlaneGeometry(width, depth).rotateX(-Math.PI / 2)

const printed = (map: Texture, roughness = 0.8) => new MeshStandardMaterial({ map, roughness })

/** Spans a mesh that receives shadows, without throwing any: right for whatever lies flat. */
function lying(shape: BufferGeometry, material: Material, [x, y, z]: Vec, yaw = 0): Mesh {
  const mesh = new Mesh(shape, material)
  mesh.position.set(x, y, z)
  mesh.rotation.y = yaw
  mesh.receiveShadow = true
  return mesh
}

/** `work` sees the board upright, as in the default view, instead of along its edges. */
const facingViewer = (kit: Kit, work: () => void) => kit.within([0, 0, 0], -BOARD_YAW, 1, work)

/** Runs `work` once per side of the board, each time with that side in front. */
function perSide(kit: Kit, work: (side: number) => void): void {
  for (let side = 0; side < 4; side++) kit.within([0, 0, 0], (side * Math.PI) / 2, 1, () => work(side))
}

// ---------- Tray and frame ----------

function addTray(kit: Kit, paints: Paints): void {
  const r = TRAY_RADIUS
  kit.turned(
    paints.rim,
    [[r - 0.15, -0.2], [r, 0.1], [r - 0.05, 0.2], [r - 0.2, 0.2], [r - 0.34, 0.04], [r - 0.75, 0]],
    [0, TABLE_Y, 0],
    { sides: 80 },
  )
  perSide(kit, () => {
    // A quarter of the top, painted for whoever sits on this side. It ends below the outer brass line.
    const top = new CircleGeometry(r - 0.75, 18, -Math.PI * 0.75, Math.PI / 2)
    const { position, uv } = top.attributes
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i), position.getY(i) + r)
    kit.put(paints.tray, top.rotateX(-Math.PI / 2), [0, TABLE_Y, 0])
  })
  const color = '#d2a75c'
  kit.turned(paints.metal, [[r - 0.08, 0.2], [r - 0.13, 0.245], [r - 0.18, 0.2]], [0, TABLE_Y, 0], { color, sides: 80 })
  for (const [radius, half] of [[r - 0.75, 0.022], [r - 0.9, 0.012]]) {
    kit.turned(paints.metal, [[radius + half, 0.004], [radius - half, 0.012]], [0, TABLE_Y, 0], { color, sides: 80 })
  }
}

function addFrame(kit: Kit, paints: Paints): void {
  const size = 2 * BOARD_HALF
  // Dark ground that shows as a fine line between the tiles.
  kit.box(paints.clay, [size + 0.2, 0.4, size + 0.2], [0, TABLE_Y + 0.12, 0], { color: '#8d7755', only: [TOP] })
  const middle = BOARD_HALF + 0.14 + RAIL_WIDTH / 2
  perSide(kit, () => {
    kit.box(paints.frame, [2 * FRAME_HALF - 0.1, RAIL_HEIGHT, RAIL_WIDTH], [0, TABLE_Y, middle], { soft: 0.1 })
    // Inlaid old brass between wood and card.
    kit.withoutShadow(() => {
      kit.box(paints.metal, [size + 0.24, 0.42, 0.07], [0, TABLE_Y + 0.25, BOARD_HALF + 0.085], { color: '#b88a45', only: [TOP] })
      kit.box(paints.metal, [2 * SEA_HALF - 0.02, 0.1, 0.05], [0, -0.075, SEA_HALF - 0.03], { color: '#b88a45', only: [TOP, FRONT, BACK] })
    })
    // Brass shoes cover the joints at the corners.
    kit.within([middle, 0, middle], 0, 1, () => {
      const [half, top] = [RAIL_WIDTH / 2 + 0.02, TABLE_Y + 0.79]
      kit.box(paints.metal, [0.62, 0.82, 0.62], [0, TABLE_Y - 0.015, 0], { color: '#bf9149', soft: 0.1 })
      kit.withoutShadow(() => {
        for (const [x, z] of [[-0.17, 0.17], [0.17, -0.17], [0.17, 0.17]]) {
          kit.ball(paints.metal, [0.045, 0.03, 0.045], [x, top + 0.015, z], { color: '#e6c07a', detail: 6, isMound: true })
        }
        for (const side of [0, Math.PI / 2]) {
          kit.within([0, 0, 0], side, 1, () => {
            for (const y of [-0.42, -0.08]) {
              kit.ball(paints.metal, [0.045, 0.045, 0.03], [0, y, half + 0.012], { color: '#e6c07a', detail: 6 })
            }
          })
        }
      })
    })
  })
}

function plates(): Mesh {
  const material = new MeshStandardMaterial({ ...namePlate(), metalness: 0.62, bumpScale: 3 })
  const [width, height] = [5, 0.566]
  const sides = [0, 1, 2, 3].map((side) =>
    new PlaneGeometry(width, height).translate(0, TABLE_Y + 0.39, FRAME_HALF + 0.004).rotateY((side * Math.PI) / 2),
  )
  return new Mesh(mergeGeometries(sides), material)
}

// ---------- Tiles and sea ----------

/** Forty separate cards, slightly raised, in a single mesh. */
function tiles(pixelsPerTile: number): Mesh {
  const { map, uvOf } = printedTiles(pixelsPerTile)
  const cards = BOARD.map((_, index) => {
    const { x, z, yaw, isCorner } = spotOf(index)
    const width = isCorner ? TILE_DEPTH : 1
    const card = cutSheet(roundedRect(width - 0.03, TILE_DEPTH - 0.03, 0.055), 0.09, { bevel: 0.012, curve: 2 })
    // The cards stand too close together for anybody to see more than their tops and edges.
    prune(card, 0.3)
    const [u0, v0, uSize, vSize] = uvOf(index)
    const { position } = card.attributes
    const [print, grain] = [new Float32Array(position.count * 2), new Float32Array(position.count * 2)]
    for (let i = 0; i < position.count; i++) {
      const [right, down] = [position.getX(i), position.getZ(i)]
      print.set([u0 + (right / width + 0.5) * uSize, v0 + (0.5 - down / TILE_DEPTH) * vSize], i * 2)
      grain.set([right * 1.6 + index * 0.31, down * 1.6], i * 2)
    }
    card.setAttribute('uv', new BufferAttribute(print, 2))
    card.setAttribute('uv1', new BufferAttribute(grain, 2))
    // The print of a corner already runs along the diagonal, so its card stays parallel to the edges.
    return card.rotateY(isCorner ? 0 : yaw).translate(x, -0.09, z)
  })
  const grain = paperGrain()
  const paper = new MeshStandardMaterial({ map, bumpMap: grain, roughnessMap: grain, bumpScale: 0.35 })
  const mesh = new Mesh(mergeGeometries(cards), paper)
  mesh.receiveShadow = true
  return mesh
}

function sea(pixelsPerUnit: number): Mesh {
  const size = 2 * SEA_HALF
  const material = new MeshStandardMaterial({ ...paintedSea(size, pixelsPerUnit), bumpScale: 1.2 })
  return lying(flat(size, size), material, [0, SEA_Y, 0])
}

// ---------- The map ----------

/** Rounds the corners of a hand-picked outline. */
function outline(points: readonly LonLat[], detail = 2): Shape {
  const line = new CatmullRomCurve3(
    points.map((point) => {
      const { x, z } = onMap(point)
      return new Vector3(x, -z, 0)
    }),
    true,
    'centripetal',
  )
  return new Shape(line.getPoints(points.length * detail).slice(0, -1).map(({ x, y }) => new Vector2(x, y)))
}

/** The same shape without the points that are as good as on a line with their neighbors. */
function straightened(shape: Shape): Shape {
  const points = shape.getPoints()
  const kept = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [kept.at(-1)!, points[(i + 1) % points.length]]
    const way = to.clone().sub(from)
    if (Math.abs(way.cross(points[i].clone().sub(from))) > 0.01 * way.length()) kept.push(points[i])
  }
  return new Shape(kept)
}

function isInside(shape: Vector2[], x: number, y: number): boolean {
  let isIn = false
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [a, b] = [shape[i], shape[j]]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) isIn = !isIn
  }
  return isIn
}

/** Layers of painted board on top of each other, like the contour model in a geography classroom. */
function addMap(kit: Kit, paints: Paints): void {
  facingViewer(kit, () => {
    const layer = (points: readonly LonLat[], from: number, thickness: number, color: string, grow = 0) =>
      kit.sheet(paints.clay, straightened(outline(points)), thickness, [0, SEA_Y + from, 0], { color, bevel: 0.022, grow, isMound: true })

    kit.withoutShadow(() => layer(MAINLAND, 0, 0.09, '#ecd49a', 0.06))
    layer(MAINLAND, 0.09, 0.09, '#a9c37c', -0.012)
    for (const hill of HILLS) layer(hill, 0.18, 0.085, '#7fa45c')
    for (const peak of PEAKS) layer(peak, 0.265, 0.08, '#c4985a')
    kit.withoutShadow(() => {
      layer(PHU_QUOC, 0, 0.09, '#ecd49a', 0.04)
      layer(PHU_QUOC, 0.09, 0.05, '#7fa45c', -0.02)
      addWoods(kit, paints)
    })

    for (const isles of [HOANG_SA, TRUONG_SA]) {
      const [largest] = isles.toSorted((a, b) => b[2] - a[2])
      for (const isle of isles) addIsle(kit, paints, isle, isle === largest)
    }
  })
}

/** Rivers, woods and the capital. */
function addWoods(kit: Kit, paints: Paints): void {
  for (const river of RIVERS) {
    const bed = river.map((point): Vec => {
      const { x, z } = onMap(point)
      return [x, SEA_Y + 0.178, z]
    })
    kit.rod(paints.glaze, bed, 0.024, { color: '#4d9fae', sides: 4, isMound: true })
  }

  // Woods on the hills: seen from above, they are what makes the layers read as landscape.
  const random = randomFrom(97)
  for (const [groups, height, count, greens] of [
    [HILLS, 0.265, 110, ['#4f7f3f', '#5f9147', '#44703a']],
    [PEAKS, 0.345, 22, ['#4a6b38', '#7d8f4a', '#5b7a3c']],
  ] as const) {
    const woods = groups.map((group) => outline(group).getPoints())
    for (let i = 0, tries = 0; i < count && tries < 9000; tries++) {
      const [x, y] = [(random() - 0.75) * 4.4, (random() - 0.5) * 7]
      if (!woods.some((wood) => isInside(wood, x, y))) continue
      i++
      const size = 0.04 + random() * 0.035
      kit.column(paints.clay, [0, size, size * 2.3], [x, SEA_Y + height - 0.01, -y], {
        color: greens[i % greens.length],
        sides: 5,
      })
    }
  }

  const capital = onMap(HA_NOI)
  kit.sheet(paints.glaze, star(0.115), 0.035, [capital.x, SEA_Y + 0.178, capital.z], { color: '#c32a1c', bevel: 0.008 })
}

function addIsle(kit: Kit, paints: Paints, [lon, lat, size]: readonly [...LonLat, size: number], isMain: boolean): void {
  const { x, z } = onMap([lon, lat])
  kit.within([x, SEA_Y, z], lon * 3, 1, () =>
    kit.withoutShadow(() => {
      kit.ball(paints.clay, [size * 1.08, 0.055, size * 0.82], [0, 0, 0], { color: '#f3e6bf', detail: 10, isMound: true })
      kit.ball(paints.clay, [size * 0.82, 0.08, size * 0.6], [0, 0.012, 0], { color: '#ead08f', detail: 8, isMound: true })
      if (!isMain) kit.ball(paints.clay, [size * 0.5, 0.085, size * 0.38], [size * 0.1, 0.05, 0], { color: '#5f9147', detail: 6, isMound: true })
    }),
  )
  if (!isMain) return
  // Lighthouse and flag stand upright for the viewer, on the island where people live.
  kit.within([x, SEA_Y + 0.06, z], 0, 1, () => {
    for (const [dx, dz, r] of [[-0.19, 0.05, 0.05], [-0.13, -0.1, 0.06], [0.2, 0.06, 0.05], [0.04, 0.13, 0.045]]) {
      kit.ball(paints.clay, [r, r * 1.1, r], [dx, 0.05, dz], { color: '#56883f', detail: 6, isMound: true })
    }
    kit.within([-0.07, 0, -0.01], 0, 1, () => {
      const [stone, red] = ['#fbf3df', '#c0392b']
      kit.column(paints.clay, [0.1, 0.115, 0.05], [0, 0, 0], { color: '#d9c79f' })
      for (let i = 0; i < 5; i++) {
        const [bottom, top] = [0.072 - i * 0.006, 0.066 - i * 0.006]
        kit.column(paints.clay, [top, bottom, 0.09], [0, 0.05 + i * 0.09, 0], { color: i % 2 ? red : stone, sides: 8, isOpen: true })
      }
      kit.column(paints.clay, [0.066, 0.056, 0.024], [0, 0.5, 0], { color: '#5b4430' })
      kit.column(paints.glaze, [0.036, 0.036, 0.07], [0, 0.524, 0], { color: '#ffe08a', sides: 10, isOpen: true })
      kit.column(paints.clay, [0.006, 0.058, 0.06], [0, 0.594, 0], { color: red, sides: 12 })
    })
    addNationalFlag(kit, paints, [0.15, 0, 0.03], 0.68)
  })
}

// ---------- Card decks ----------

/** Seen upright: Cơ Hội at the left corner of the sea, Khí Vận at the right one. */
const DECKS = [
  { deck: 'CHANCE', x: -4.25, z: 0.05, turn: 0.06 },
  { deck: 'FORTUNE', x: 4.2, z: -0.35, turn: -0.05 },
] as const
const CARD = [1.5, 1] as const
const DECK_TOP = SEA_Y + 0.33

function addDecks(kit: Kit, paints: Paints): void {
  facingViewer(kit, () => {
    for (const { x, z, turn } of DECKS) {
      kit.within([x, SEA_Y, z], turn, 1, () => {
        const [w, d] = [CARD[0] + 0.24, CARD[1] + 0.24]
        kit.box(paints.oak, [w, 0.06, d], [0, 0, 0], { color: '#a87446', only: [TOP] })
        for (const side of [-1, 1]) {
          kit.box(paints.oak, [w, 0.15, 0.08], [0, 0, side * (d / 2 - 0.04)], { color: '#9a673c', soft: 0, isMound: true })
          kit.box(paints.oak, [0.08, 0.15, d], [side * (w / 2 - 0.04), 0, 0], { color: '#9a673c', soft: 0, isMound: true })
        }
        const random = randomFrom(Math.round(x * 100) + 900)
        // The card on top throws the shadow for all of them.
        kit.withoutShadow(() => {
          for (let i = 0; i < 12; i++) {
            kit.within([(random() - 0.5) * 0.035, 0.06 + i * 0.0223, (random() - 0.5) * 0.035], (random() - 0.5) * 0.05, 1, () =>
              kit.box(paints.clay, [CARD[0], 0.02, CARD[1]], [0, 0, 0], { color: i % 2 ? '#fbf4e2' : '#e4d3ae', only: WALLS }),
            )
          }
        })
      })
    }
  })
}

function deckTops(): Mesh[] {
  return DECKS.map(({ deck, x, z, turn }) => {
    const [cos, sin] = [Math.cos(-BOARD_YAW), Math.sin(-BOARD_YAW)]
    const at: Vec = [x * cos + z * sin, DECK_TOP, -x * sin + z * cos]
    const top = lying(flat(...CARD), printed(cardBack(deck)), at, turn - BOARD_YAW)
    top.castShadow = true
    return top
  })
}

// ---------- Corners ----------

/** How far down its tile the gate stands: further back, its roofs would cover the names of both neighbors. */
const GATE = -0.14

function onCorner(kit: Kit, index: number, work: () => void): void {
  const { x, z, yaw } = spotOf(index)
  kit.within([x, 0, z], yaw, 1, work)
}

const PAVILION = -0.32

/**
 * Everything on a corner stands at its back, with room for the figures in front, and small enough not to hide a neighbor's name.
 * Returns the models from files, which take the place of ours.
 */
function addCorners(kit: Kit, paints: Paints): Group[] {
  const gate = modelOf('go-gate', [0.86, 0.8, 0.28], '#a43a26')
  const pavilion = modelOf('parking-pavilion', [1.4, 0.96, 0.62], '#a43a26')
  if (!gate) onCorner(kit, 0, () => kit.within([0, 0, GATE], 0, 0.6, () => addGate(kit, paints)))
  onCorner(kit, 10, () => addCell(kit, paints))
  if (!pavilion) onCorner(kit, 20, () => kit.within([0, 0, PAVILION], 0, 1, () => addPavilion(kit, paints)))
  onCorner(kit, 30, () => kit.within([0.06, 0, -0.38], 0, 0.76, () => addBarrier(kit, paints)))
  return ([[0, GATE, gate], [20, PAVILION, pavilion]] as const).flatMap(([index, down, model]) => {
    if (!model) return []
    const { x, z } = onTile(spotOf(index), 0, down)
    model.position.set(x, 0, z)
    model.rotation.y = spotOf(index).yaw
    return [model]
  })
}

/** Invisible, for clicks on the corner buildings, which are not objects of their own. */
function cornerTargets(): Mesh[] {
  return ([[0, 0, GATE, 0.6], [10, ...CELL, 0.5], [20, 0, PAVILION, 0.8], [30, 0.06, -0.38, 0.6]] as const).map(([index, right, down, height]) => {
    const target = new Mesh(new CylinderGeometry(height * 0.35, height * 0.7, height, 12), new MeshBasicMaterial({ visible: false }))
    const { x, z } = onTile(spotOf(index), right, down)
    target.position.set(x, height / 2, z)
    target.userData.tile = index
    return target
  })
}

/** A panel with an arched doorway in it. */
function archedWall(width: number, height: number, doorWidth: number, doorHeight: number): Shape {
  const wall = new Shape()
  wall.moveTo(-width / 2, 0).lineTo(width / 2, 0).lineTo(width / 2, height).lineTo(-width / 2, height)
  const door = new Path()
  const [r, spring] = [doorWidth / 2, doorHeight - doorWidth / 2]
  door.moveTo(-r, 0.001).lineTo(-r, spring).absarc(0, spring, r, Math.PI, 0, true).lineTo(r, 0.001)
  wall.holes.push(door)
  return wall
}

/** Cổng tam quan: one tall archway between two lower ones, each under its own swept roof. */
function addGate(kit: Kit, paints: Paints): void {
  const [ochre, trim, stone] = ['#e9b95c', '#a43a26', '#d8c8a8']
  kit.box(paints.clay, [1.42, 0.05, 0.4], [0, 0, 0], { color: stone, soft: 0.015 })
  kit.sheet(paints.wall, archedWall(0.56, 0.74, 0.34, 0.6), 0.2, [0, 0.05, -0.1], { color: ochre, upright: true })
  for (const side of [-1, 1]) {
    kit.sheet(paints.wall, archedWall(0.4, 0.46, 0.21, 0.35), 0.16, [side * 0.44, 0.05, -0.08], { color: ochre, upright: true })
    for (const [x, height] of [[0.27, 0.82], [0.65, 0.54]]) {
      kit.box(paints.clay, [0.085, height, 0.25], [side * x, 0.03, 0], { color: trim, soft: 0.012 })
      kit.box(paints.clay, [0.115, 0.05, 0.28], [side * x, 0.03, 0], { color: stone, soft: 0.01 })
    }
    sweptRoof(kit, paints, [0.56, 0.13, 0.42], [side * 0.45, 0.55, 0], { rows: 14, lift: 0.08 })
  }
  sweptRoof(kit, paints, [0.86, 0.15, 0.5], [0, 0.85, 0], { rows: 14, lift: 0.1, ridge: 0.7 })
  kit.box(paints.wall, [0.42, 0.14, 0.18], [0, 0.97, 0], { color: ochre, soft: 0.01 })
  sweptRoof(kit, paints, [0.66, 0.17, 0.4], [0, 1.11, 0], { rows: 14, lift: 0.1 })
  kit.ball(paints.glaze, 0.045, [0, 1.325, 0], { color: '#d9a441' })
}

/** The lock-up: bars all around, no roof, so that whoever sits inside can be seen. */
function addCell(kit: Kit, paints: Paints): void {
  const [side, height, iron] = [CELL_SIZE, 0.44, '#4b4744']
  kit.within([CELL[0], 0, CELL[1]], BOARD_YAW, 1, () => {
    for (let edge = 0; edge < 4; edge++) {
      kit.within([0, 0, 0], (edge * Math.PI) / 2, 1, () => {
        const reach = side / 2 - 0.03
        kit.box(paints.clay, [side, 0.05, 0.075], [0, 0, reach], { color: '#a89680', soft: 0.012 })
        for (const y of [0.24, height - 0.02]) kit.box(paints.metal, [side, 0.032, 0.036], [0, y, reach], { color: iron, soft: 0.008 })
        for (let i = 1; i < 9; i++) {
          kit.box(paints.metal, [0.021, height - 0.05, 0.021], [-side / 2 + (i * side) / 9, 0.05, reach], { color: iron, only: WALLS })
        }
        kit.box(paints.wall, [0.1, height + 0.05, 0.1], [reach, 0, reach], { color: '#c9b592', soft: 0.014 })
        kit.box(paints.clay, [0.135, 0.035, 0.135], [reach, height + 0.05, reach], { color: '#a43a26', soft: 0.01 })
      })
    }
    // Door with its padlock, on the side of the visitors' path.
    kit.box(paints.metal, [0.03, 0.05, 0.03], [-0.13, 0.3, side / 2 + 0.005], { color: '#d9ac4e', soft: 0.008 })
    kit.ring(paints.metal, 0.018, 0.006, [-0.13, 0.355, side / 2 + 0.005], { color: '#8d8a84', sides: 10 })
  })
}

/** Đình: an open hall under one large red roof. */
function addPavilion(kit: Kit, paints: Paints): void {
  const [wood, stone] = ['#8c3a24', '#d6c7a6']
  kit.box(paints.clay, [1.36, 0.06, 0.62], [0, 0, 0], { color: stone, soft: 0.015 })
  kit.box(paints.clay, [1.24, 0.05, 0.52], [0, 0.06, 0], { color: '#c2b08c', soft: 0.012 })
  kit.box(paints.clay, [0.4, 0.05, 0.12], [0, 0, 0.35], { color: stone, soft: 0.012 })
  for (const x of [-0.54, -0.2, 0.2, 0.54]) {
    for (const z of [-0.2, 0.2]) {
      kit.column(paints.glaze, [0.032, 0.036, 0.4], [x, 0.11, z], { color: wood, sides: 8, isOpen: true })
      kit.column(paints.clay, [0.045, 0.052, 0.03], [x, 0.11, z], { color: stone, sides: 8 })
    }
  }
  kit.box(paints.wall, [1.0, 0.36, 0.05], [0, 0.11, -0.19], { color: '#e6bb6a', soft: 0.01 })
  for (const z of [-0.2, 0.2]) kit.box(paints.glaze, [1.2, 0.055, 0.05], [0, 0.46, z], { color: wood, soft: 0.012 })
  sweptRoof(kit, paints, [1.66, 0.36, 0.98], [0, 0.52, 0], { rows: 11, lift: 0.17, ridge: 0.52 })
  // Two dragons chasing the sun are too small to model; a sun disc between two waves stands for them.
  kit.ball(paints.glaze, [0.05, 0.05, 0.03], [0, 0.96, 0], { color: '#d9a441' })
  for (const side of [-1, 1]) {
    kit.rod(paints.glaze, [[side * 0.4, 0.9, 0], [side * 0.27, 0.96, 0], [side * 0.17, 0.93, 0], [side * 0.1, 0.97, 0]], 0.02, {
      color: '#e8d7b4',
      sides: 4,
    })
  }
}

/** A police barrier with its guard house. */
function addBarrier(kit: Kit, paints: Paints): void {
  const [cream, red] = ['#fbf3df', '#c0392b']
  kit.within([-0.42, 0, -0.02], 0, 1, () => {
    kit.box(paints.clay, [0.42, 0.04, 0.38], [0, 0, 0], { color: '#cbbb98', soft: 0.01 })
    kit.box(paints.wall, [0.36, 0.44, 0.32], [0, 0.04, 0], { color: '#e9c06a', soft: 0.015 })
    kit.box(paints.glaze, [0.2, 0.16, 0.02], [0.04, 0.24, 0.16], { color: '#6fa3b8', soft: 0.006 })
    kit.box(paints.clay, [0.24, 0.02, 0.03], [0.04, 0.22, 0.165], { color: '#8c3a24', soft: 0 })
    kit.box(paints.clay, [0.24, 0.02, 0.03], [0.04, 0.4, 0.165], { color: '#8c3a24', soft: 0 })
    sweptRoof(kit, paints, [0.54, 0.16, 0.48], [0, 0.48, 0], { rows: 14, lift: 0.06, ridge: 0.4 })
  })
  kit.box(paints.clay, [0.1, 0.34, 0.12], [-0.1, 0, 0.17], { color: '#5b4a3c', soft: 0.02 })
  for (let i = 0; i < 7; i++) {
    kit.box(paints.clay, [0.115, 0.07, 0.05], [-0.02 + i * 0.113, 0.255, 0.17], { color: i % 2 ? cream : red, soft: 0.008 })
  }
  kit.column(paints.clay, [0.02, 0.026, 0.24], [0.68, 0, 0.17], { color: '#5b4a3c', sides: 8 })
  // No entry.
  kit.column(paints.metal, [0.016, 0.016, 0.66], [0.36, 0, -0.05], { color: '#a9a49a', sides: 8 })
  kit.column(paints.clay, [0.155, 0.155, 0.03], [0.36, 0.72, -0.03], { color: cream, turn: [Math.PI / 2, 0, 0], sides: 24 })
  kit.column(paints.clay, [0.138, 0.138, 0.034], [0.36, 0.72, -0.028], { color: red, turn: [Math.PI / 2, 0, 0], sides: 24 })
  kit.box(paints.clay, [0.19, 0.045, 0.01], [0.36, 0.7125, -0.012], { color: cream, soft: 0 })
}

/** Printed rather than modelled, to stay sharp. */
function parkingSign(): Mesh {
  const spot = spotOf(20)
  const { x, z } = onTile(spot, 0.88, -0.1)
  const sign = new Mesh(new PlaneGeometry(0.24, 0.24), printed(signboard('P', '#1f4f86', 1)))
  sign.position.set(x, 0.5, z)
  sign.rotation.y = spot.yaw
  return sign
}

// ---------- Gold ----------

/** A small tray on each side of the board, with coins and bars. */
function addGold(kit: Kit, paints: Paints): void {
  perSide(kit, (side) => {
    kit.within([side % 2 ? 0.3 : -0.3, TABLE_Y, FRAME_HALF + 1.24], side % 2 ? -0.09 : 0.07, 1, () => {
      const [w, d] = [2.5, 1.25]
      kit.box(paints.oak, [w, 0.08, d], [0, 0, 0], { color: '#8a5a34', only: [TOP] })
      for (const s of [-1, 1]) {
        kit.box(paints.oak, [w, 0.2, 0.1], [0, 0, s * (d / 2 - 0.05)], { color: '#9a673c', soft: 0, isMound: true })
        kit.box(paints.oak, [0.1, 0.2, d], [s * (w / 2 - 0.05), 0, 0], { color: '#9a673c', soft: 0, isMound: true })
      }
      const random = randomFrom(131 + side * 17)
      // Bars: three below, two across them, one on top.
      for (const [x, y, z, turn] of [[-0.86, 0, 0.27, 0], [-0.86, 0, 0, 0.03], [-0.86, 0, -0.27, -0.04], [-0.88, 1, 0.13, 0.05], [-0.84, 1, -0.14, -0.02], [-0.86, 2, 0, 0.35]]) {
        kit.within([x + 0.12, 0.08 + y * 0.135, z], turn, 1, () => addBar(kit, paints))
      }
      const stacks = [[0.02, -0.28, 9], [0.36, -0.3, 6], [0.2, 0.02, 12], [0.55, 0, 4], [0.86, -0.22, 7], [0.02, 0.32, 3], [0.88, 0.14, 2], [0.5, 0.32, 5]]
      for (const [x, z, count] of stacks) {
        for (let i = 0; i < count; i += 5) {
          const at: Vec = [x + (random() - 0.5) * 0.03, 0.08 + i * COIN_HEIGHT, z + (random() - 0.5) * 0.03]
          kit.within(at, random() * 3, 1, () => addCoins(kit, paints, Math.min(count - i, 5), i + 5 >= count))
        }
      }
      kit.within([0.8, 0.09, 0.4], 0.4, 1, () => addCoins(kit, paints, 1, true))
    })
  })
}

const COIN_HEIGHT = 0.042

/** Old coins on top of each other. Only if nothing else lies on them, the square hole of the uppermost one is seen. */
function addCoins(kit: Kit, paints: Paints, count: number, isOnTop: boolean): void {
  const [color, sides, height] = ['#e8b64a', 16, count * COIN_HEIGHT]
  const stack = new CylinderGeometry(0.146, 0.146, height, sides, 1, isOnTop)
  const { uv } = stack.attributes
  // One picture per coin. The lids, which come after the outside, get the plain gold from the middle of it.
  for (let i = 0; i < uv.count; i++) uv.setY(i, i < 2 * (sides + 1) ? uv.getY(i) * count : 0.5)
  kit.put(paints.coins, stack, [0, height / 2, 0], { color, isMound: true })
  if (!isOnTop) return
  kit.withoutShadow(() => {
    kit.turned(paints.metal, [[0.146, height], [0, height - 0.006]], [0, 0, 0], { color, sides })
    kit.box(paints.metal, [0.062, 0.01, 0.062], [0, height - 0.012, 0], { color: '#8a5f1f', only: [TOP] })
  })
}

function addBar(kit: Kit, paints: Paints): void {
  // A brick with slanted sides, as it comes out of the mould.
  const profile = new Shape()
  profile.moveTo(-0.125, 0).lineTo(0.125, 0).lineTo(0.09, 0.13).lineTo(-0.09, 0.13)
  kit.sheet(paints.metal, profile, 0.6, [-0.3, 0, 0], { color: '#edbd4f', bevel: 0.014, upright: true, turn: [0, Math.PI / 2, 0], isMound: true })
  kit.box(paints.metal, [0.3, 0.008, 0.09], [0, 0.128, 0], { color: '#c99a35', only: [TOP] })
}
