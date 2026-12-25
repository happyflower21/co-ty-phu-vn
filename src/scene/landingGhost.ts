import { Group, MathUtils, Mesh, MeshBasicMaterial, type MeshStandardMaterial, type Object3D, type Texture } from 'three'
import { ghostOf, type Ghost } from './ghosts'
import { mixed } from './kit'
import { spotOf, tileAt, type Point } from './layout'
import { buildDecal, buildSelection, puff } from './modelsBuilder'
import { WARNING_INK } from './print'
import { isCalm } from './studio'
import { Tag } from './tags'
import { INK } from './textures'

// Where a figure is about to come down, from the moment that the dice lie still until it stands there.

const { clamp } = MathUtils

const OPACITY = 0.38
const APPEAR_MS = 140
const FADE_MS = 200
const DUST_MS = 620
/** From one mark on the way to the next, so that they run ahead of the figure. */
const STAGGER_MS = 16

/** One place that the figure touches on its way. */
export interface Step {
  at: Point
  /** Which way it leaves, or looks when it stays. */
  yaw: number
  landsAt: number
}

export interface Journey {
  /** The figure itself, without its shadow. */
  model: Object3D
  primary: string
  /** The last one is where it stays. */
  steps: readonly Step[]
  startsAt: number
  text: string
  /** The sign has a red border. */
  isPerilous: boolean
  /** Everything is red. */
  leadsToJail: boolean
}

/** What all of them are made from. */
export type LandingStock = Record<'ring' | 'step', Texture> & { dust: Mesh }

export class LandingGhost {
  /** In the board's own coordinates. */
  readonly root = new Group()
  private readonly ghost: Ghost
  private readonly ring: Mesh
  /** Around the whole tile. */
  private readonly frame: Mesh
  private readonly trail: { mark: Mesh; bornAt: number; passedAt: number }[]
  private readonly dust: Mesh
  private readonly tag = new Tag((unit) => clamp(unit * 0.5, 27, 34), { width: 1024, isSmall: true })
  private readonly startsAt: number
  private landsAt: number
  private isCalledOff = false

  constructor(stock: LandingStock, { model, primary, steps, startsAt, text, isPerilous, leadsToJail }: Journey) {
    const color = leadsToJail ? WARNING_INK : primary
    const { at, yaw, landsAt } = steps.at(-1)!
    this.startsAt = startsAt
    this.landsAt = landsAt
    const spot = new Group()
    spot.position.set(at.x, 0, at.z)
    this.ghost = ghostOf(model, color)
    this.ghost.root.rotation.y = yaw
    this.ring = buildDecal(stock.ring, color, 0, 0.8)
    this.ring.position.y = 0.0065
    this.dust = stock.dust.clone()
    this.dust.material = (stock.dust.material as MeshStandardMaterial).clone()
    ;(this.dust.material as MeshStandardMaterial).color.set(mixed('#e6d2a6', color, 0.55))
    this.tag.write(text, isPerilous || leadsToJail ? { edge: WARNING_INK, ink: WARNING_INK } : { edge: color, ink: INK })
    this.tag.sprite.position.y = 0.92
    // Above the sum of the dice.
    this.tag.sprite.renderOrder = 10
    spot.add(this.ghost.root, this.ring, this.dust, this.tag.sprite)

    const tile = spotOf(tileAt(at)!)
    const paint = new MeshBasicMaterial({ color, transparent: true, depthWrite: false })
    this.frame = new Mesh(buildSelection(tile.isCorner, 0).geometry, paint)
    this.frame.position.set(tile.x, 0, tile.z)
    this.frame.rotation.y = tile.isCorner ? 0 : tile.yaw

    this.trail = steps.slice(0, -1).map((step, i) => {
      const mark = buildDecal(stock.step, color, 0, 0.5)
      mark.position.set(step.at.x, 0.0055, step.at.z)
      mark.rotation.y = step.yaw
      return { mark, bornAt: startsAt + i * STAGGER_MS, passedAt: step.landsAt }
    })
    this.root.add(spot, this.frame, ...this.trail.map(({ mark }) => mark))
    this.animate(-Infinity)
  }

  /** Nobody is coming any more: fades right away, unless it is doing so already. */
  callOff(now: number): void {
    if (now >= this.landsAt) return
    this.landsAt = now
    this.isCalledOff = true
  }

  /** Brings everything to where it is at `now`. Returns false once there is nothing left to show. */
  animate(now: number): boolean {
    const { ghost, ring, frame, dust, tag, landsAt, startsAt } = this
    const calm = isCalm()
    /** Comes up at the start, and goes when `until` has come. */
    const presence = (from: number, until: number) =>
      clamp((now - from) / APPEAR_MS, 0, 1) * clamp(1 - (now - until) / FADE_MS, 0, 1)
    const here = presence(startsAt, landsAt)
    const seconds = calm || now < startsAt ? 0 : (now - startsAt) / 1000
    const leaving = clamp((now - landsAt) / FADE_MS, 0, 1)

    ghost.fade(OPACITY * here)
    ghost.root.scale.setScalar(1 - 0.22 * leaving)
    ghost.root.position.y = 0.05 + 0.04 * Math.sin(seconds * 5)
    const beat = Math.sin(seconds * 5)
    show(ring, 0.95 * here)
    ring.rotation.y = seconds * 0.8
    ring.scale.setScalar((1 + 0.07 * beat) * (1 - 0.3 * leaving))
    show(frame, (0.8 + 0.2 * beat) * here)
    tag.sprite.visible = here > 0
    tag.sprite.material.opacity = here
    for (const { mark, bornAt, passedAt } of this.trail) {
      // Those that nobody reaches any more go with the rest.
      show(mark, 0.75 * presence(bornAt, Math.min(passedAt, landsAt)))
    }

    const since = this.isCalledOff ? 1 : clamp((now - landsAt) / DUST_MS, 0, 1)
    puff(dust, now >= landsAt ? since : 1, 0.62)
    return leaving < 1 || since < 1
  }

  dispose(): void {
    this.root.removeFromParent()
    this.ghost.dispose()
    this.tag.dispose()
    for (const { mark } of this.trail) discard(mark)
    for (const part of [this.ring, this.frame]) discard(part)
    ;(this.dust.material as MeshStandardMaterial).dispose()
  }
}

function show(part: Mesh, opacity: number): void {
  ;(part.material as MeshBasicMaterial).opacity = opacity
  part.visible = opacity > 0
}

/** Each has a shape and a paint of its own. Pictures are shared. */
function discard(part: Mesh): void {
  part.geometry.dispose()
  ;(part.material as MeshBasicMaterial).dispose()
}
