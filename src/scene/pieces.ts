import { Group, MathUtils, Quaternion, Vector3, type Material, type Mesh, type Object3D } from 'three'
import { BOARD, OWNABLE_TILES } from '../engine/boardData'
import { isMonopoly } from '../engine/reducer'
import type { GameState } from '../engine/types'
import { DICE_BOUNCES, DICE_MS, SPOTLIGHT_MS } from '../network/pace'
import { SEA_Y } from './boardBuilder'
import {
  BOARD_YAW,
  DIE_TURNS,
  lookOf,
  rollKey,
  spotOf,
  standingSpot,
  TILE_DEPTH,
  walkKey,
  walkOf,
  type Point,
} from './layout'
import {
  buildBlackout,
  buildDecal,
  buildDice,
  buildDust,
  buildFestival,
  buildFigure,
  buildHotel,
  buildHouse,
  buildLandmarkHotel,
  buildLot,
  buildMonopolyTrim,
  buildOwnerMark,
  buildSelection,
  buildVilla,
  DIE_SIZE,
  dressDice,
  onBase,
  type DieModel,
} from './modelsBuilder'
import type { Paints } from './paints'
import { SEAT_INK } from './print'
import { mortgageStamp, randomFrom, softSpot } from './textures'

const { clamp, damp, lerp } = MathUtils

const SHADE = '#2b1a0c'

/** One movement of a figure: a hop, a slide or a long arc. Times are those of `performance.now()`. */
interface Leg {
  from: Point
  to: Point
  startsAt: number
  ms: number
  height: number
}

interface Figure {
  root: Group
  body: Group
  shadow: Mesh
  /** Under way or still to come. */
  legs: Leg[]
}

interface Die {
  mesh: DieModel
  shadow: Mesh
  from: Point
  rest: Point
  axis: Vector3
  /** Radians that it rolls from the hand to where it rests. */
  roll: number
  final: Quaternion
  landsAt: number
}

/** Something that has just been put on the board, with the dust it raises. */
interface Drop {
  model: Object3D
  dust: Mesh
  /** How far the dust spreads, relative to what a building throws up. */
  reach: number
  startsAt: number
}

/**
 * Everything on the board that the game changes: figures, dice, houses and the marks on the tiles.
 * Told about every new state, it works out by itself what has to be seen moving.
 */
export class Pieces {
  /** In the board's own coordinates. */
  readonly root = new Group()
  private readonly models: ReturnType<typeof castModels>
  private readonly figures: Figure[]
  private readonly dice: Die[]
  private readonly tiles = new Map<number, { key: string; group: Group }>()
  private drops: Drop[] = []

  private isFirst = true
  private roll: string | null = null
  private walk: string | null = null
  private ring: Object3D | null = null
  private animatedAt = 0

  constructor(paints: Paints, state: GameState) {
    this.models = castModels(paints)
    // Out of sight, yet cleaned up with everything else in the scene.
    const store = new Group().add(...Object.values(this.models).flat(2))
    store.visible = false

    const contact = softSpot()
    this.figures = state.players.map(({ token }) => {
      const [root, body] = [new Group(), buildFigure(paints, token)]
      const shadow = groundShadow(contact, 0.84)
      root.add(body, shadow)
      root.rotation.y = -BOARD_YAW
      return { root, body, shadow, legs: [] }
    })

    // The dice are thrown by the viewer, so they live in the viewer's coordinates.
    const hand = new Group()
    hand.rotation.y = -BOARD_YAW
    this.dice = buildDice().map((mesh, i) => {
      const shadow = groundShadow(contact, 1.05)
      hand.add(mesh, shadow)
      const rest = DICE_REST[i]
      return { mesh, shadow, from: rest, rest, axis: new Vector3(1, 0, 0), roll: 0, final: new Quaternion(), landsAt: 0 }
    })
    this.root.add(store, hand, ...this.figures.map(({ root }) => root))
  }

  /** Where the figure of `players[seat]` is right now, in world coordinates. */
  whereIs(seat: number): Vector3 {
    return this.figures[seat].root.getWorldPosition(new Vector3())
  }

  /** When the figure of `players[seat]` sets off, or did. Infinity when it has nowhere to go. */
  departureOf(seat: number): number {
    const leg = this.figures[seat].legs.at(0)
    // Making room for somebody else is no journey.
    return leg && leg.height > 0.2 ? leg.startsAt : Infinity
  }

  sync(state: GameState): void {
    const now = performance.now()
    const walk = walkOf(state)
    const roll = rollKey(state)
    const isNewRoll = roll !== null && roll !== this.roll
    // Whoever opens the page in the middle of a game sees the dice of the last roll lying there.
    const isThrown = isNewRoll && (!this.isFirst || !!walk?.hasDice)
    if (this.isFirst || isNewRoll) this.placeDice(state, isThrown ? now : -Infinity)
    this.roll = roll

    // Everybody reads the card first, and then sees what it does.
    const hasCard = state.news.some(({ kind }) => kind === 'CARD')
    this.moveFigures(state, now + (isThrown ? DICE_MS : hasCard ? SPOTLIGHT_MS : 0))
    for (const index of OWNABLE_TILES) this.dress(index, state, now)
    this.isFirst = false
  }

  /** What `lookOf` numbers, in the color of a seat. */
  sitesOf(seat: number): Group[] {
    return this.models.sites[seat].map((site) => site.clone())
  }

  /** Draws a bright line around a tile. */
  select(tile: number | null): void {
    this.ring?.removeFromParent()
    this.ring = null
    if (tile === null) return
    const { x, z, yaw, isCorner } = spotOf(tile)
    this.ring = this.models.selections[isCorner ? 1 : 0].clone()
    this.ring.position.set(x, 0, z)
    // Corners are printed diagonally on a card that lies straight.
    this.ring.rotation.y = isCorner ? 0 : yaw
    this.root.add(this.ring)
  }

  /** Brings everything to where it is at `now`. Returns whether anything is still moving. */
  animate(now: number): boolean {
    const seconds = Math.min((now - this.animatedAt) / 1000, 0.1)
    this.animatedAt = now
    const moving = [
      ...this.figures.map((figure) => stepFigure(figure, now, seconds)),
      ...this.dice.map((die) => stepDie(die, now)),
    ]
    this.drops = this.drops.filter((drop) => stepDrop(drop, now))
    return moving.includes(true) || this.drops.length > 0
  }

  // ---------- Figures ----------

  private moveFigures(state: GameState, startsAt: number): void {
    const { players, currentPlayerIndex } = state
    const walk = walkOf(state)
    const key = walkKey(state)
    const isNewWalk = key !== this.walk
    this.walk = key
    for (const [seat, figure] of this.figures.entries()) {
      const player = players[seat]
      figure.root.visible = !player.bankrupt
      figure.root.userData.tile = player.position
      if (this.isFirst) {
        const { x, z } = standingSpot(players, seat)
        figure.root.position.set(x, 0, z)
      }
      if (walk && seat === currentPlayerIndex) {
        if (!isNewWalk) continue
        for (const tile of walk.tiles) {
          // As if stopping there: where others already stand, it comes down next to them.
          const spot = standingSpot(players.with(seat, { ...player, position: tile }), seat)
          send(figure, spot, startsAt, walk.hopMs, 0.52)
        }
        continue
      }
      const spot = standingSpot(players, seat)
      const goal = figure.legs.at(-1)?.to ?? figure.root.position
      const distance = Math.hypot(spot.x - goal.x, spot.z - goal.z)
      // Off to jail in one long arc; otherwise just making room for somebody.
      if (distance > 1.8) send(figure, spot, startsAt, 850, 2.4)
      else if (distance > 0.001) send(figure, spot, startsAt, 240, 0.12)
    }
  }

  // ---------- Dice ----------

  private placeDice(state: GameState, thrownAt: number): void {
    // Before the first roll, they lie there as somebody left them.
    const values = state.dice ?? [5, 3]
    const random = randomFrom(state.turn * 61 + state.doublesCount * 7 + values[0] * 13 + values[1])
    // Everybody throws dice of their own.
    dressDice(this.dice.map(({ mesh }) => mesh), state.players[state.currentPlayerIndex].dice)
    for (const [i, die] of this.dice.entries()) {
      const near = () => (random() - 0.5) * 0.16
      die.rest = { x: DICE_REST[i].x + near(), z: DICE_REST[i].z + near() }
      die.from = { x: die.rest.x - 1.5 + i * 1.4 + near(), z: die.rest.z + 4.3 }
      // It rolls forwards, whichever way it flies.
      die.axis.set(die.rest.z - die.from.z, 0, die.from.x - die.rest.x).normalize()
      die.roll = 13 + random() * 5
      const [x, z] = DIE_TURNS[values[i]]
      die.final
        .setFromAxisAngle(Y, (random() - 0.5) * 1.3)
        .multiply(new Quaternion().setFromAxisAngle(X, x))
        .multiply(new Quaternion().setFromAxisAngle(Z, z))
      die.landsAt = thrownAt + DICE_MS - (1 - i) * 90
    }
  }

  // ---------- Tiles ----------

  /** Puts on a tile whatever its deed says; does nothing as long as the deed says the same. */
  private dress(index: number, state: GameState, now: number): void {
    const { ownerId, level, mortgaged, festivalUntil, blackoutUntil } = state.properties[index]
    const seat = state.players.findIndex(({ id }) => id === ownerId)
    const [hasFestival, isDark] = [festivalUntil >= state.turn, blackoutUntil >= state.turn]
    const hasMonopoly = isMonopoly(state, index)
    const key = [seat, level, mortgaged, hasFestival, isDark, hasMonopoly].join()
    const before = this.tiles.get(index)
    if (before?.key === key) return
    before?.group.removeFromParent()

    const { x, z, yaw, inner } = spotOf(index)
    const group = new Group()
    group.position.set(x, 0, z)
    group.rotation.y = yaw
    group.userData = { tile: index, seat, level, hasMonopoly }
    /** `right` as in `onTile`; positive `inwards` is towards the buildings. */
    const put = (model: Object3D, inwards: number, right = 0, y = 0): Object3D => {
      const copy = model.clone()
      copy.position.set(right, y, inwards * inner)
      group.add(copy)
      return copy
    }
    const { sites, marks, trims, festival, blackout, darkness, stamp } = this.models
    const last = before?.group.userData
    if (seat >= 0) {
      const mark = put(marks[seat], -0.69)
      const site = BOARD[index].kind === 'STREET' ? put(sites[seat][lookOf(index, level)], 0.575) : mark
      if (!this.isFirst && (seat !== last?.seat || level > last.level)) this.drop(site, group, now)
    }
    if (hasMonopoly) {
      const trim = put(trims[openSides(index)], 0)
      if (!this.isFirst && !last?.hasMonopoly) this.drop(trim, group, now, 1.9)
    }
    if (mortgaged) put(stamp, 0, 0, 0.004)
    if (isDark) {
      put(darkness, 0, 0, 0.005)
      put(blackout, -0.57)
    }
    if (hasFestival) put(festival, 0.34)

    this.root.add(group)
    this.tiles.set(index, { key, group })
  }

  private drop(model: Object3D, group: Group, now: number, reach = 1): void {
    const dust = this.models.dust.clone()
    // Every cloud of dust fades on its own.
    dust.material = (dust.material as Material).clone()
    dust.position.set(model.position.x, 0, model.position.z)
    group.add(dust)
    this.drops.push({ model, dust, reach, startsAt: now })
  }
}

const [X, Y, Z] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]

/** On the water west of the map: far enough from the cards, the coast and each other for any turn of a die. */
const DICE_REST: readonly Point[] = [
  { x: -3.05, z: 1.3 },
  { x: -2.1, z: 1.9 },
]

/** Bit 1: the neighbor to the left is of the same color. Bit 2: the one to the right is. */
function openSides(index: number): number {
  const group = (tile: number) => {
    const deed = BOARD[tile % BOARD.length]
    return deed.kind === 'STREET' && deed.group
  }
  const next = spotOf(index).inner
  const isKin = (tile: number) => Number(group(tile) === group(index))
  return isKin(index - next) + 2 * isKin(index + next)
}

/** One of each; the board gets copies, which share shapes and paints with these. */
const castModels = (paints: Paints) => ({
  /** By seat and look. */
  sites: castSites(paints),
  marks: SEAT_INK.map((color) => buildOwnerMark(paints, color)),
  trims: [0, 1, 2, 3].map((open) => buildMonopolyTrim(paints, (open & 1) > 0, (open & 2) > 0)),
  festival: buildFestival(paints),
  blackout: buildBlackout(paints),
  darkness: buildDecal(null, '#241a14', 0.5, 0.97, TILE_DEPTH - 0.03),
  stamp: buildDecal(mortgageStamp(), '#ffffff', 1, 0.97, TILE_DEPTH - 0.03),
  dust: buildDust(),
  selections: [false, true].map(buildSelection),
})

function castSites(paints: Paints): Group[][] {
  const buildings = [
    [buildHouse(paints), 0.5],
    [buildVilla(paints), 0.76],
    [buildHotel(paints), 0.9],
    [buildLandmarkHotel(paints), 0.9],
  ] as const
  return SEAT_INK.map((color) => [
    buildLot(paints, color),
    ...buildings.map(([building, width]) => onBase(paints, building, color, width)),
  ])
}

function groundShadow(contact: ReturnType<typeof softSpot>, width: number): Mesh {
  const shadow = buildDecal(contact, SHADE, 0.6, width)
  shadow.position.y = 0.008
  shadow.renderOrder = 1
  return shadow
}

/** Adds a leg after those that are still to come. */
function send({ root, legs }: Figure, to: Point, startsAt: number, ms: number, height: number): void {
  const last = legs.at(-1)
  const { x, z } = last?.to ?? root.position
  legs.push({ from: { x, z }, to, startsAt: Math.max(startsAt, last ? last.startsAt + last.ms : 0), ms, height })
}

/** Which way to look when going there: along the way, but never with the back to the viewer. */
function facing({ from, to }: Leg): number {
  const ahead = Math.atan2(to.x - from.x, to.z - from.z) + BOARD_YAW
  const turn = Math.atan2(Math.sin(ahead), Math.cos(ahead))
  return clamp(turn, -0.95, 0.95) - BOARD_YAW
}

function stepFigure({ root, body, shadow, legs }: Figure, now: number, seconds: number): boolean {
  while (legs.length > 0 && now >= legs[0].startsAt + legs[0].ms) {
    const [{ to }] = legs.splice(0, 1)
    root.position.set(to.x, 0, to.z)
    body.position.y = 0
  }
  const leg = legs.at(0)
  const t = leg ? Math.max((now - leg.startsAt) / leg.ms, 0) : 0
  let stretch = 1
  if (leg && t > 0) {
    // On the ground for a moment at both ends: crouching to jump, and giving way on landing.
    const air = clamp((t - 0.12) / 0.76, 0, 1)
    const lift = 4 * air * (1 - air)
    root.position.set(lerp(leg.from.x, leg.to.x, air), 0, lerp(leg.from.z, leg.to.z, air))
    root.rotation.y = damp(root.rotation.y, facing(leg), 16, seconds)
    body.position.y = lift * leg.height
    stretch = leg.height < 0.2 ? 1 : lift > 0 ? 1 + lift * 0.14 : 0.74
  }
  body.scale.y = damp(body.scale.y, stretch, 26, seconds)
  body.scale.x = body.scale.z = 1 / Math.sqrt(body.scale.y)
  const { y } = body.position
  shadow.scale.setScalar(1 + y * 0.35)
  ;(shadow.material as Material).opacity = 0.6 / (1 + y * 2.2)
  return leg !== undefined || Math.abs(body.scale.y - 1) > 0.002
}

const BOUNCE_HEIGHTS = [2.3, 0.72, 0.26, 0.07]

/** How high a die is above the board. The first bounce starts at its top, in the hand. */
function bounce(t: number): number {
  let from = -DICE_BOUNCES[0]
  for (const [i, to] of DICE_BOUNCES.entries()) {
    if (t < to) {
      const u = (t - from) / (to - from)
      return 4 * BOUNCE_HEIGHTS[i] * u * (1 - u)
    }
    from = to
  }
  return 0
}

const up = new Vector3()
const DIE_ROUNDING = DIE_SIZE * 0.17

function stepDie({ mesh, shadow, from, rest, axis, roll, final, landsAt }: Die, now: number): boolean {
  const t = clamp(1 - (landsAt - now) / DICE_MS, 0, 1)
  const left = (1 - t) ** 2.4
  const [x, z] = [lerp(rest.x, from.x, left), lerp(rest.z, from.z, left)]
  mesh.quaternion.setFromAxisAngle(axis, -left * roll).multiply(final)
  // A die standing on an edge has its middle further up than one lying flat.
  up.copy(Y).applyQuaternion(mesh.quaternion.clone().invert())
  const corner = Math.abs(up.x) + Math.abs(up.y) + Math.abs(up.z)
  const height = bounce(t)
  mesh.position.set(x, SEA_Y + height + corner * (DIE_SIZE / 2 - DIE_ROUNDING) + DIE_ROUNDING, z)
  shadow.position.set(x, SEA_Y + 0.008, z)
  shadow.scale.setScalar(1 + height * 0.4)
  ;(shadow.material as Material).opacity = 0.6 / (1 + height * 2)
  return t < 1
}

const FALL_MS = 430
const DUST_MS = 620

function stepDrop({ model, dust, reach, startsAt }: Drop, now: number): boolean {
  const t = Math.max(now - startsAt, 0) / FALL_MS
  const since = clamp((now - startsAt - FALL_MS) / DUST_MS, 0, 1)
  model.position.y = Math.max(1 - t * t, 0) * 1.7
  // Gives a little when it hits the card: "cộp".
  model.scale.y = t < 1 ? 1.04 : 1 - 0.2 * Math.max(1 - since * 4, 0)
  dust.visible = t >= 1 && since < 1
  const spread = (0.5 + 0.8 * Math.sqrt(since)) * reach
  dust.scale.set(spread, 1 - since * 0.8, spread)
  const material = dust.material as Material
  material.opacity = 1 - since * since
  if (since < 1) return true
  dust.removeFromParent()
  material.dispose()
  return false
}
