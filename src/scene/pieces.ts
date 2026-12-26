import { Group, MathUtils, Vector3, type Material, type Mesh, type Object3D } from 'three'
import { BOARD, OWNABLE_TILES } from '../engine/boardData'
import { isMonopoly } from '../engine/reducer'
import type { GameState } from '../engine/types'
import { DICE_MS, SPOTLIGHT_MS } from '../network/pace'
import { RAIL_Y, SEA_Y } from './boardBuilder'
import { Callouts } from './callouts'
import { DiceCup } from './dice'
import { CLOSE_UP } from './kit'
import { LandingGhost } from './landingGhost'
import {
  AIM_MS,
  BOARD_YAW,
  landingSign,
  lookOf,
  rollKey,
  spotOf,
  standingSpot,
  walkKey,
  walkOf,
  type Point,
} from './layout'
import {
  buildBlackout,
  buildDust,
  buildFace,
  buildFestival,
  buildFigure,
  buildHotel,
  buildHouse,
  buildLandmarkHotel,
  buildLot,
  buildMonopolyTrim,
  buildOwnerMark,
  buildSalePost,
  buildSelection,
  buildVilla,
  groundShadow,
  puff,
} from './modelsBuilder'
import type { Paints } from './paints'
import { faceOf, money, TOKEN_INK, type Picks, type TokenInk } from './print'
import { SellPropertyHighlight } from './sellPropertyHighlight'
import { StillLife } from './stillLife'
import { footprints, paperGrain, printedFace, randomFrom, softSpot } from './textures'

const { clamp, damp, lerp } = MathUtils

/** One movement of a figure: a hop, a slide or a long arc. Times are those of `performance.now()`. */
interface Leg {
  from: Point
  to: Point
  startsAt: number
  ms: number
  height: number
}

interface Figure {
  primary: string
  root: Group
  body: Group
  shadow: Mesh
  /** Under way or still to come. */
  legs: Leg[]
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
  private readonly paints: Paints
  /** Those of the seats. */
  private readonly inks: readonly TokenInk[]
  private readonly models: ReturnType<typeof castModels>
  private readonly figures: Figure[]
  readonly cup: DiceCup
  private readonly pixelsPerTile: number
  /** The cards of tiles that belong or once belonged to somebody. */
  private readonly faces = new Map<number, ReturnType<typeof buildFace>>()
  private readonly tiles = new Map<number, { key: string; group: Group }>()
  /** Stands in for all that is in `tiles`, whenever nothing happens to it. */
  private readonly stillLife = new StillLife()
  private drops: Drop[] = []
  /** Where a figure is about to come down. The one before may still be fading when the next one shows up. */
  private landings: { ghost: LandingGhost; turn: number }[] = []
  readonly highlight: SellPropertyHighlight
  /** What is written above all of it. */
  readonly callouts = new Callouts()

  private isFirst = true
  private roll: string | null = null
  private walk: string | null = null
  private ring: Object3D | null = null
  private animatedAt = 0

  constructor(paints: Paints, state: GameState, pixelsPerTile: number) {
    this.pixelsPerTile = pixelsPerTile
    this.paints = paints
    this.inks = state.players.map(({ token }) => TOKEN_INK[token])
    this.models = castModels(paints, this.inks)
    // Out of sight, yet cleaned up with everything else in the scene.
    const { landing: _, ...models } = this.models
    const store = new Group().add(...Object.values(models).flat(2))
    store.visible = false

    const contact = softSpot()
    this.figures = state.players.map(({ token }) => {
      const [root, body] = [new Group(), buildFigure(paints, token)]
      const shadow = groundShadow(contact, 0.84)
      root.add(body, shadow)
      root.rotation.y = -BOARD_YAW
      return { primary: TOKEN_INK[token].primary, root, body, shadow, legs: [] }
    })
    // Ready to be shown at once: the first one of each kind would otherwise hold up the frame that needs it.
    const steps = [{ at: { x: 0, z: 0 }, yaw: 0, landsAt: 0 }]
    for (const { body: model, primary } of this.figures) {
      store.add(new LandingGhost(this.models.landing, new Callouts(), { model, primary, steps, startsAt: 0, text: '', isPerilous: false, leadsToJail: false }).root)
    }

    // The dice are thrown by the viewer, so they live in the viewer's coordinates.
    this.cup = new DiceCup(contact, { rests: DICE_REST, y: SEA_Y, flight: 1, size: 1, mat: 2.08 }, this.callouts)
    this.cup.root.rotation.y = -BOARD_YAW
    const post = new Group().add(buildSalePost(paints), groundShadow(contact, 0.34))
    this.highlight = new SellPropertyHighlight(this.callouts, post)
    this.root.add(store, this.stillLife.root, this.cup.root, this.highlight.root, ...this.figures.map(({ root }) => root))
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

  /** Every time here and below is on the clock of whoever calls, which may run faster than the real one. */
  sync(state: GameState, now = performance.now()): void {
    this.stillLife.hide()
    const walk = walkOf(state)
    const roll = rollKey(state)
    const isNewRoll = roll !== null && roll !== this.roll
    // Whoever opens the page in the middle of a game sees the dice of the last roll lying there.
    const isThrown = isNewRoll && (!this.isFirst || !!walk?.hasDice)
    if (this.isFirst || isNewRoll) this.throwDice(state, isThrown ? now : -Infinity)
    this.roll = roll

    // Everybody reads the card first, and then sees what it does.
    const hasCard = state.news.some(({ kind }) => kind === 'CARD')
    for (const { ghost, turn } of this.landings) if (turn !== state.turn) ghost.callOff(now)
    this.moveFigures(state, now, now + (isThrown ? DICE_MS : hasCard ? SPOTLIGHT_MS : 0))
    for (const index of OWNABLE_TILES) {
      this.print(index, state)
      this.dress(index, state, now)
    }
    this.isFirst = false
  }

  /** What `lookOf` numbers, in the color of a seat, and made for a picture of its own. To be cleaned up by the caller. */
  sitesOf(seat: number): Group[] {
    return SITES.map((build) => build(this.paints, this.inks[seat], CLOSE_UP))
  }

  /** Leaves only the tiles in the light that can be picked. To be told after every `sync`. */
  pick(picks: Picks | null, now = performance.now()): void {
    const placeOf = (tile: number) => {
      const { group } = this.tiles.get(tile)!
      const { building, seat } = group.userData
      return { group, building, card: this.faces.get(tile)!, primary: this.figures[seat].primary }
    }
    if (picks) this.stillLife.hide()
    this.highlight.show(picks, placeOf, now)
  }

  /** Draws a bright line around a tile. */
  select(tile: number | null): void {
    this.highlight.select(tile)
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
    const moving = [...this.figures.map((figure) => stepFigure(figure, now, seconds)), this.cup.animate(now)]
    this.drops = this.drops.filter((drop) => stepDrop(drop, now))
    this.landings = this.landings.filter(({ ghost }) => {
      const isThere = ghost.animate(now)
      if (!isThere) ghost.dispose()
      return isThere
    })
    if (this.drops.length === 0 && this.highlight.isIdle) this.stillLife.show(Array.from(this.tiles.values(), ({ group }) => group))
    return moving.includes(true) || this.drops.length > 0 || this.landings.length > 0
  }

  // ---------- Figures ----------

  private moveFigures(state: GameState, now: number, startsAt: number): void {
    const { players, currentPlayerIndex, news } = state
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
        // The dashboard can send somebody to where they already stand.
        if (!isNewWalk || !walk.tiles.length) continue
        for (const tile of walk.tiles) {
          // As if stopping there: where others already stand, it comes down next to them.
          const spot = standingSpot(players.with(seat, { ...player, position: tile }), seat)
          send(figure, spot, startsAt + AIM_MS, walk.hopMs, 0.52)
        }
        this.foresee(state, now, figure, figure.legs.slice(-walk.tiles.length))
        continue
      }
      const spot = standingSpot(players, seat)
      const goal = figure.legs.at(-1)?.to ?? figure.root.position
      const distance = Math.hypot(spot.x - goal.x, spot.z - goal.z)
      if (distance < 0.001) continue
      // Off to jail in one long arc, even for a visitor; otherwise just making room for somebody.
      if (news.some(({ kind, playerId }) => kind === 'JAIL' && playerId === player.id)) {
        send(figure, spot, startsAt + AIM_MS, 850, 2.4)
        this.foresee(state, now, figure, figure.legs.slice(-1))
      } else if (distance > 1.8) send(figure, spot, startsAt, 850, 2.4)
      else send(figure, spot, startsAt, 240, 0.12)
    }
  }

  /** Shows from `AIM_MS` before the first of these legs on where the last one ends. */
  private foresee(state: GameState, now: number, { body, primary }: Figure, legs: readonly Leg[]): void {
    for (const { ghost } of this.landings) ghost.callOff(now)
    const steps = legs.map((leg, i) => {
      const next = legs.at(i + 1)
      const yaw = next ? Math.atan2(next.from.x - next.to.x, next.from.z - next.to.z) : facing(leg)
      return { at: leg.to, yaw, landsAt: leg.startsAt + LANDS_AT * leg.ms }
    })
    const startsAt = legs[0].startsAt - AIM_MS
    const ghost = new LandingGhost(this.models.landing, this.callouts, { model: body, primary, steps, startsAt, ...landingSign(state) })
    this.landings.push({ ghost, turn: state.turn })
    this.root.add(ghost.root)
  }

  private throwDice(state: GameState, thrownAt: number): void {
    // Before the first roll, they lie there as somebody left them.
    const values = state.dice ?? [5, 3]
    const random = randomFrom(state.turn * 61 + state.doublesCount * 7 + values[0] * 13 + values[1])
    // Everybody throws dice of their own.
    this.cup.play(values, state.players[state.currentPlayerIndex].dice, thrownAt, random)
  }

  // ---------- Tiles ----------

  /** Lays a new card on a tile whenever its owner, its rent or its state is another one. */
  private print(index: number, state: GameState): void {
    const face = faceOf(state, index)
    const key = JSON.stringify(face)
    let card = this.faces.get(index)
    if (!card) {
      if (!face) return
      card = this.models.face.clone()
      card.material = card.material.clone()
      const { x, z, yaw } = spotOf(index)
      card.position.set(x, 0.0025, z)
      card.rotation.y = yaw
      this.faces.set(index, card)
      this.root.add(card)
    }
    if (card.userData.key === key) return
    card.userData.key = key
    card.visible = face !== null
    if (!face) return
    card.material.map?.dispose()
    card.material.map = printedFace(index, face, this.pixelsPerTile)
  }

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
    this.stillLife.forget()

    const { x, z, yaw, inner } = spotOf(index)
    const group = new Group()
    group.position.set(x, 0, z)
    group.rotation.y = yaw
    group.userData = { tile: index, seat, level, mortgaged, hasMonopoly, building: null }
    /** By the distance from the middle of the tile towards the outer edge of the board. */
    const put = (model: Object3D, outwards: number, y = 0): Object3D => {
      const copy = model.clone()
      copy.position.set(0, y, -outwards * inner)
      group.add(copy)
      return copy
    }
    const { sites, marks, trims, festival, blackout } = this.models
    const last = before?.group.userData
    // A mortgaged plot is as good as empty: there is only the stamp on its card.
    const isStreet = BOARD[index].kind === 'STREET'
    if (seat >= 0 && !(isStreet && mortgaged)) {
      const site = isStreet ? put(sites[seat][lookOf(index, level)], SITE) : put(marks[seat], 0.735)
      if (isStreet && level > 0) group.userData.building = site
      const isNew = seat !== last?.seat || level > last.level
      if (!this.isFirst && isNew) this.drop(site, group, now)
    }
    const sale = state.news.find((event) => (event.kind === 'SELL' || event.kind === 'MORTGAGE') && event.tile === index)
    if (!this.isFirst && sale && 'amount' in sale && seat === last?.seat && (level < last.level || mortgaged > last.mortgaged)) {
      this.highlight.sendOff(index, last.building, this.figures[seat].primary, `+${money(sale.amount)}`, now)
    }
    if (hasMonopoly) {
      const trim = put(trims[openSides(index)], 0)
      if (!this.isFirst && !last?.hasMonopoly) this.drop(trim, group, now, 1.9)
    }
    // On the wooden rail behind the tile, clear of everything that is printed.
    if (isDark) put(blackout, 1.1, RAIL_Y)
    if (hasFestival) put(festival, 1.3, RAIL_Y)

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

/** From the middle of a tile outwards to the middle of whatever is built there. */
const SITE = 0.62

/**
 * On the water southwest of the map: far enough from the cards, the coast and each other for any turn of a die, and
 * as far to the left as possible, away from the buttons in the middle. What lies under them must not reach the prices.
 */
const DICE_REST: readonly Point[] = [
  { x: -4, z: 1.2 },
  { x: -2.98, z: 1.28 },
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

const SITES = [buildLot, buildHouse, buildVilla, buildHotel, buildLandmarkHotel]

/** One of each; the board gets copies, which share shapes and paints with these. `inks` are those of the seats. */
const castModels = (paints: Paints, inks: readonly TokenInk[], dust = buildDust()) => ({
  /** By seat and look. */
  sites: inks.map((ink) => SITES.map((build) => build(paints, ink))),
  marks: inks.map((ink) => buildOwnerMark(paints, ink)),
  trims: [0, 1, 2, 3].map((open) => buildMonopolyTrim(paints, (open & 1) > 0, (open & 2) > 0)),
  face: buildFace(paperGrain()),
  festival: buildFestival(paints),
  blackout: buildBlackout(paints),
  dust,
  /** For `LandingGhost`. */
  landing: { ...footprints(), dust },
  selections: [false, true].map((isCorner) => buildSelection(isCorner)),
})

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

/** When a figure is back on the ground, as a share of the time for a leg. */
const LANDS_AT = 0.88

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
    const air = clamp((t - (1 - LANDS_AT)) / (2 * LANDS_AT - 1), 0, 1)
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

const FALL_MS = 430
const DUST_MS = 620

function stepDrop({ model, dust, reach, startsAt }: Drop, now: number): boolean {
  const t = Math.max(now - startsAt, 0) / FALL_MS
  const since = clamp((now - startsAt - FALL_MS) / DUST_MS, 0, 1)
  model.position.y = Math.max(1 - t * t, 0) * 1.7
  // Gives a little when it hits the card: "cộp".
  model.scale.y = t < 1 ? 1.04 : 1 - 0.2 * Math.max(1 - since * 4, 0)
  puff(dust, t < 1 ? 1 : since, reach)
  if (since < 1) return true
  dust.removeFromParent()
  ;(dust.material as Material).dispose()
  return false
}
