import {
  BackSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  ShapeGeometry,
  type BufferGeometry,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
  Vector3,
} from 'three'
import type { Callout, Callouts } from './callouts'
import { ghostOf, type Ghost } from './ghosts'
import { roundedRect } from './kit'
import { BOARD_YAW, spotOf, TILE_DEPTH } from './layout'
import { buildSelection } from './modelsBuilder'
import type { Picks } from './print'
import { isCalm } from './studio'

// Which tiles can be picked, while somebody looks for one to sell, to pawn, to celebrate on or to cut off: everything
// else is in the shade. And what a sale takes off the board, on its way up.

const { clamp, damp, lerp } = MathUtils

/** From full light to the shade, and back. */
const SHADE_MS = 260
/** What is left of the light in the shade. */
const SHADED = 0.42
const BRONZE = '#f0bd55'
const SENT_OFF_MS = 350
const GAIN_MS = 1150
/** From the first moment of a signpost until it stands still. */
const PLANT_MS = 420
/** The corner of a tile where it stands, clear of the houses and the price. */
const CORNER = new Vector3(0.4, 0, 0.1 - TILE_DEPTH / 2)
/** Just above it. */
const TAG_Y = 0.8
const POST_SIZE = 1.4

/** How bright everything is that cannot be picked. */
export const lightIn = (shade: number): number => lerp(1, SHADED, shade)

/** What there is on a tile that belongs to somebody. */
export interface Place {
  /** Everything that stands there. */
  group: Object3D
  card: Mesh<BufferGeometry, MeshStandardMaterial>
  /** Null for a plot without a house, a station or a company. */
  building: Object3D | null
  primary: string
}

/** The marks on one tile. */
interface Mark extends Place {
  key: string
  root: Group
  /** Hovers above the card. */
  sheet: Group
  pane: Mesh<BufferGeometry, MeshBasicMaterial>
  frame: Mesh<BufferGeometry, MeshBasicMaterial>
  /** A small signpost in the corner, and the price above it. */
  offer: { post: Object3D; tag: Callout } | null
  bornAt: number
  /** Whether a click takes the building away, rather than the whole tile. */
  isSale: boolean
  /** The building that is about to go, for as long as the tile is pointed at. */
  ghost: Ghost | null
  /** From 0 to 1: how far it has come up to meet the pointer. */
  lift: number
}

interface Farewell {
  root: Group
  ghost: Ghost
  gain: Callout
  startsAt: number
}

/** One of each, for as long as the board is there: what is out of use for a moment would have to be compiled again. */
const stock = () => {
  const paint = (color: string) => new MeshBasicMaterial({ color, transparent: true, depthWrite: false })
  const pane = new Mesh(new ShapeGeometry(roundedRect(0.95, TILE_DEPTH - 0.05, 0.05), 4).rotateX(-Math.PI / 2), paint('#ffffff'))
  const frame = new Mesh(buildSelection(false, -0.02).geometry, paint(BRONZE))
  const rim = Object.assign(paint(BRONZE), { side: BackSide, opacity: 0.75 })
  return { pane, frame, rim }
}

export class SellPropertyHighlight {
  /** In the board's own coordinates. */
  readonly root = new Group()
  /** From 0 to 1: how far everything that cannot be picked is in the shade. */
  shade = 0
  private readonly stock = stock()
  private readonly callouts: Callouts
  /** With a soft shadow of its own. */
  private readonly post: Object3D
  private isOn = false
  private readonly marks = new Map<number, Mark>()
  private farewells: Farewell[] = []
  private hovered: number | null = null
  private selected: number | null = null
  /** Paints for whatever stays in the light, by those that they stand in for. */
  private readonly lit = new Map<Material, MeshStandardMaterial>()
  private animatedAt = 0

  constructor(callouts: Callouts, post: Object3D) {
    this.callouts = callouts
    this.post = post
    const { pane, frame, rim } = this.stock
    const store = new Group().add(pane, frame, post, new Mesh(pane.geometry, rim))
    store.visible = false
    this.root.add(store)
  }

  /**
   * Leaves only these tiles in the light, or everything when there are none to choose from. To be told after every
   * change of the board.
   */
  show(picks: Picks | null, placeOf: (tile: number) => Place, now: number): void {
    this.isOn = picks !== null
    // The marks stay until it is bright again.
    if (!picks) return
    for (const [tile, mark] of this.marks) if (!picks.has(tile)) this.remove(tile, mark)
    for (const [tile, pick] of picks) {
      const place = placeOf(tile)
      const key = [pick?.isSale, pick?.gain, place.primary].join()
      const before = this.marks.get(tile)
      if (before?.key === key && before.group === place.group) continue
      if (before) this.remove(tile, before)
      this.marks.set(tile, { ...this.mark(tile, place, pick), key, lift: before?.lift ?? 0, bornAt: before?.bornAt ?? now })
    }
  }

  /** Whether everything has its own paint. */
  get isIdle(): boolean {
    return !this.isOn && this.marks.size === 0
  }

  /** Returns whether a click there would pick something. */
  hover(tile: number | null): boolean {
    this.hovered = this.isOn && tile !== null && this.marks.has(tile) ? tile : null
    return this.hovered !== null
  }

  /** Where nothing can be hovered over, the tile that has been tapped is the one to look at. */
  select(tile: number | null): void {
    this.selected = tile
  }

  /** A building, or the whole tile when there is none, goes up and away, and the money for it as well. */
  sendOff(tile: number, building: Object3D | null, primary: string, gain: string, now: number): void {
    const root = this.rootOn(tile)
    let model: Object3D
    if (building) model = building
    else {
      const pane = this.stock.pane.clone()
      pane.material = pane.material.clone()
      pane.material.color.set(primary)
      model = pane
    }
    const ghost = ghostOf(model, primary)
    ghost.root.position.y = 0.03
    if (!building) ((model as Mesh).material as Material).dispose()
    root.add(ghost.root)
    const flying = this.callouts.hang({ kind: 'GAIN', text: gain }, root, new Vector3(0, 0.8, 0))
    this.farewells.push({ root, ghost, gain: flying, startsAt: now })
  }

  /** Brings everything to where it is at `now`. Returns whether there is anything to see. */
  animate(now: number): boolean {
    const [seconds, calm] = [Math.min((now - this.animatedAt) / 1000, 0.1), isCalm()]
    this.animatedAt = now
    const step = calm ? 1 : (seconds * 1000) / SHADE_MS
    this.shade = clamp(this.shade + (this.isOn ? step : -step), 0, 1)
    if (this.shade === 0 && !this.isOn && this.marks.size > 0) this.clear()

    const gain = 1 / lightIn(this.shade)
    for (const [paint, lit] of this.lit) lit.color.copy((paint as MeshStandardMaterial).color).multiplyScalar(gain)
    const beat = calm ? 0.5 : (1 + Math.sin(now / 330)) / 2
    for (const [tile, mark] of this.marks) {
      const isMeant = this.isOn && tile === (this.hovered ?? this.selected)
      mark.lift = damp(mark.lift, isMeant ? 1 : 0, 13, seconds)
      this.stepMark(mark, beat, gain, isMeant)
      if (mark.offer) stepOffer(mark.offer, calm ? 1 : clamp((now - mark.bornAt) / PLANT_MS, 0, 1), this.shade, beat, isMeant)
    }
    this.farewells = this.farewells.filter((farewell) => {
      const isThere = stepFarewell(farewell, now, calm)
      if (!isThere) this.callouts.take(farewell.gain)
      return isThere
    })
    return this.shade > 0 || this.farewells.length > 0
  }

  // ---------- Marks ----------

  private stepMark(mark: Mark, beat: number, gain: number, isMeant: boolean): void {
    const { sheet, pane, frame, card, lift, isSale, building } = mark
    card.material.color.setScalar(gain)
    sheet.position.y = 0.02 + 0.025 * beat + 0.12 * lift
    // What is about to go is covered: the tile when it gets pawned, otherwise its house.
    pane.material.opacity = this.shade * lerp(0.1 + 0.1 * beat, isSale ? 0.24 : 0.55, lift)
    frame.material.opacity = this.shade * lerp(0.6 + 0.4 * beat, 1, lift)
    if (!isSale) return
    if (isMeant && !mark.ghost) {
      mark.ghost = ghostOf(building!, mark.primary)
      mark.root.add(mark.ghost.root)
    }
    if (!mark.ghost) return
    mark.ghost.root.position.y = 0.2 * lift + 0.03 * beat
    mark.ghost.fade(0.5 * lift * this.shade)
    if (lift > 0.01 || isMeant) return
    mark.ghost.dispose()
    mark.ghost = null
  }

  private mark(tile: number, place: Place, pick: { isSale: boolean; gain: string } | null): Omit<Mark, 'key' | 'lift' | 'bornAt'> {
    const root = this.rootOn(tile)
    const sheet = new Group()
    const [pane, frame] = [this.stock.pane, this.stock.frame].map((part) => {
      const copy = part.clone()
      copy.material = part.material.clone()
      sheet.add(copy)
      return copy
    })
    pane.material.color.set(place.primary)
    root.add(sheet)
    if (place.building) {
      root.add(outlineOf(place.building, this.stock.rim))
    }
    this.brighten(place.group)
    let offer: Mark['offer'] = null
    if (pick) {
      const post = this.post.clone()
      post.position.copy(CORNER)
      // Towards the viewer, on all four sides of the board.
      post.rotation.y = -BOARD_YAW - spotOf(tile).yaw
      this.brighten(post)
      root.add(post)
      const tag = this.callouts.hang({ kind: 'DEAL', tile, ...pick }, root, CORNER.clone().setY(TAG_Y))
      // Away from the tiles: on the near sides over the sea, on the far ones over the rim of the table.
      tag.lean = Math.floor(tile / 10) % 2 ? -1 : 1
      offer = { post, tag }
    }
    return { ...place, root, sheet, pane, frame, offer, ghost: null, isSale: pick !== null && pick.isSale }
  }

  private rootOn(tile: number): Group {
    const { x, z, yaw } = spotOf(tile)
    const root = new Group()
    root.position.set(x, 0, z)
    root.rotation.y = yaw
    this.root.add(root)
    return root
  }

  private remove(tile: number, { root, pane, frame, offer, ghost, group, card }: Mark): void {
    root.removeFromParent()
    pane.material.dispose()
    frame.material.dispose()
    this.callouts.take(offer?.tag ?? null)
    ghost?.dispose()
    card.material.color.setScalar(1)
    this.darken(group)
    this.marks.delete(tile)
  }

  private clear(): void {
    for (const [tile, mark] of this.marks) this.remove(tile, mark)
    for (const paint of this.lit.values()) paint.dispose()
    this.lit.clear()
  }

  // ---------- Light ----------

  /** Everything there gets paints that make up for the light that is gone. */
  private brighten(group: Object3D): void {
    group.traverse((part) => {
      // Dust is gone in a moment, and has paint of its own. Metal cannot reflect more than all of the light.
      if (!(part instanceof Mesh) || part.material.transparent || part.material.metalness > 0.5) return
      const lit = this.lit.get(part.material) ?? part.material.clone()
      this.lit.set(part.material, lit)
      part.material = lit
    })
  }

  private darken(group: Object3D): void {
    const plain = new Map([...this.lit].map(([paint, lit]) => [lit as Material, paint]))
    group.traverse((part) => {
      if (part instanceof Mesh) part.material = plain.get(part.material) ?? part.material
    })
  }
}

/** A little larger than the model and a little further away, so that it only shows around it. */
function outlineOf(model: Object3D, paint: Material): Object3D {
  const outline = model.clone()
  outline.position.y = 0
  outline.scale.set(1.1, 1.14, 1.28)
  outline.traverse((part) => {
    if (!(part instanceof Mesh)) return
    Object.assign(part, { material: paint, castShadow: false, receiveShadow: false })
    part.onBeforeRender = (_, __, camera) => {
      part.updateWorldMatrix(false, false)
      const { x, y, z } = camera.getWorldDirection(new Vector3()).multiplyScalar(0.12)
      const { elements } = part.matrixWorld
      elements[12] += x
      elements[13] += y
      elements[14] += z
    }
  })
  return outline
}

/** The signpost comes up out of the board, a little too far at first, and then sways. */
function stepOffer({ post, tag }: NonNullable<Mark['offer']>, t: number, shade: number, beat: number, isMeant: boolean): void {
  const grown = t < 1 ? 1 - Math.cos(t * Math.PI * 2.5) * (1 - t) ** 2 : 1
  post.scale.setScalar(Math.max(POST_SIZE * grown * shade, 0.001))
  post.children[0].position.y = 0.012 + 0.03 * beat
  Object.assign(tag, { opacity: shade, isRaised: isMeant })
}

function stepFarewell({ root, ghost, gain, startsAt }: Farewell, now: number, calm: boolean): boolean {
  const [away, up] = [SENT_OFF_MS, GAIN_MS].map((ms) => clamp((now - startsAt) / ms, 0, 1))
  ghost.fade(0.6 * (1 - away))
  if (!calm) {
    ghost.root.position.y = 0.03 + 0.42 * away
    gain.anchor.position.y = 0.8 + 0.9 * (1 - (1 - up) ** 2)
  }
  gain.opacity = Math.min((1 - up) * 3.5, 1)
  if (up < 1) return true
  ghost.dispose()
  root.removeFromParent()
  return false
}
