import { Group, MathUtils, Quaternion, Vector3, type Mesh, type MeshBasicMaterial } from 'three'
import type { DiceSet } from '../engine/types'
import { DICE_BOUNCES, DICE_MS } from '../network/pace'
import type { Callout, Callouts } from './callouts'
import { DIE_TURNS, type Point } from './layout'
import { buildDice, DIE_ROUNDING, DIE_SIZE, dressDice, groundShadow, type DieModel } from './modelsBuilder'
import type { softSpot } from './textures'

// A throw of the dice, from the hand to the sum that comes up above them. Where everything is at any moment
// follows from the time of the throw alone, so all screens show the same, and a slow one just skips frames.

const { clamp, lerp } = MathUtils
const [X, Y, Z] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]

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

export interface Ground {
  /** Where the two of them come to rest. */
  rests: readonly Point[]
  y: number
  /** How far they fly, compared to a throw across the big table. */
  flight: number
  /** How high they bounce, compared to the same. */
  size: number
}

const SUM_MS = 1350
const FADE_MS = 250
/** From then on, the sum has been read, and the camera may look at something else. */
const READ_MS = 800
const JOLT_MS = 240
/** How dark it is right below a die: they are heavy, and nothing but this says so once they lie still. */
const SHADOW = 0.9

export class DiceCup {
  /** In the coordinates of whoever throws: they stand at +z. */
  readonly root = new Group()
  private readonly ground: Ground
  private readonly dice: Die[]
  /** The sum that comes up above them. */
  private label: Callout | null = null
  private readonly callouts: Callouts
  private values: readonly [number, number] = [1, 1]
  private set: DiceSet = 'CREAM'
  /** Above the two of them. */
  private readonly middle = new Vector3()
  /** When both dice lie still. */
  private restsAt = -Infinity
  private endsAt = -Infinity

  constructor(contact: ReturnType<typeof softSpot>, ground: Ground, callouts: Callouts) {
    this.ground = ground
    this.callouts = callouts
    this.dice = buildDice().map((mesh, i) => {
      const shadow = groundShadow(contact, 1.3)
      this.root.add(mesh, shadow)
      const rest = ground.rests[i]
      return { mesh, shadow, from: rest, rest, axis: X.clone(), roll: 0, final: new Quaternion(), landsAt: -Infinity }
    })
    this.animate(0)
  }

  /** Throws the dice at `thrownAt`. When that is long ago, they just lie there. */
  play(values: readonly [number, number], set: DiceSet, thrownAt: number, random: () => number): void {
    const { rests, flight } = this.ground
    dressDice(this.dice.map(({ mesh }) => mesh), set)
    for (const [i, die] of this.dice.entries()) {
      const near = () => (random() - 0.5) * 0.16
      die.rest = { x: rests[i].x + near(), z: rests[i].z + near() }
      die.from = { x: die.rest.x + 1.9 * flight + near(), z: die.rest.z + 1.9 * flight }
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
    this.restsAt = thrownAt + DICE_MS
    this.endsAt = this.restsAt + SUM_MS
    this.values = values
    this.set = set
    const [{ rest: one }, { rest: other }] = this.dice
    const { y, size } = this.ground
    this.middle.set((one.x + other.x) / 2, y + DIE_SIZE * (1 + size), (one.z + other.z) / 2)
    this.hush()
  }

  /** Brings everything to where it is at `now`. Returns whether anything is still moving. */
  animate(now: number): boolean {
    for (const die of this.dice) this.stepDie(die, now)
    if (now < this.restsAt || now >= this.endsAt) this.hush()
    else {
      const [one, other] = this.values
      this.label ??= this.callouts.hang({ kind: 'SUM', sum: one + other, isDouble: one === other, set: this.set }, this.root, this.middle)
      this.label.opacity = clamp((this.endsAt - now) / FADE_MS, 0, 1)
    }
    return now < this.endsAt
  }

  /** Takes the sum away. */
  hush(): void {
    this.callouts.take(this.label)
    this.label = null
  }

  get readAt(): number {
    return this.restsAt + READ_MS
  }

  /** How far the first die to come down shakes the table, from -1 to 1. */
  joltAt(now: number): number {
    const hitAt = this.dice[0].landsAt - DICE_MS * (1 - DICE_BOUNCES[0])
    const t = (now - hitAt) / JOLT_MS
    return t > 0 && t < 1 ? Math.sin(t * Math.PI * 4) * (1 - t) ** 2 : 0
  }

  private stepDie(die: Die, now: number): void {
    const { mesh, shadow, from, rest, axis, roll, final, landsAt } = die
    const { y, size } = this.ground
    const t = clamp(1 - (landsAt - now) / DICE_MS, 0, 1)
    const left = (1 - t) ** 2.4
    const [x, z] = [lerp(rest.x, from.x, left), lerp(rest.z, from.z, left)]
    const height = bounce(t) * size
    mesh.quaternion.setFromAxisAngle(axis, -left * roll).multiply(final)
    // A die standing on an edge has its middle further up than one lying flat.
    up.copy(Y).applyQuaternion(mesh.quaternion.clone().invert())
    const corner = Math.abs(up.x) + Math.abs(up.y) + Math.abs(up.z)
    mesh.position.set(x, y + height + corner * (DIE_SIZE / 2 - DIE_ROUNDING) + DIE_ROUNDING, z)
    shadow.position.set(x, y + 0.008, z)
    shadow.scale.setScalar(1 + height * 0.4)
    ;(shadow.material as MeshBasicMaterial).opacity = SHADOW / (1 + height * 2)
  }
}

const up = new Vector3()

const BOUNCE_HEIGHTS = [2.3, 0.72, 0.26, 0.07]

/** How high a die is above the ground. The first bounce starts at its top, in the hand. */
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
