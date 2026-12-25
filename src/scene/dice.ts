import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  Vector3,
  type Object3D,
  type Texture,
} from 'three'
import type { DiceSet } from '../engine/types'
import { DICE_BOUNCES, DICE_MS } from '../network/pace'
import type { Callout, Callouts } from './callouts'
import { DiceShine } from './diceShine'
import { DiceSwirl } from './diceSwirl'
import { bristles, ringMarks } from './diceTextures'
import { DIE_TURNS, type Point } from './layout'
import { buildDecal, buildDice, DIE_ROUNDING, DIE_SIZE, dressDice, groundShadow, type DieModel } from './modelsBuilder'
import { isCalm } from './studio'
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
  /** The one of its corners that goes around the most while it rolls, and with it the one across. */
  corner: Vector3
  landsAt: number
}

/** Something flat that spreads on the ground and fades. */
interface Ring {
  mesh: Mesh
  startsAt: number
  ms: number
  width: number
  opacity: number
  /** Radians that it turns in that time. Such a one does not spread: it lies there like a mat. */
  turn: number
}

/** A grain of glowing dust: a soft round spot, which the air soon slows down. */
interface Bit {
  bornAt: number
  seconds: number
  from: Vector3
  speed: Vector3
  /** Units per second, per second. */
  weight: number
  size: number
  color: Color
  /** Milliseconds after which there is another one like it. */
  every?: number
}

export interface Ground {
  /** Where the two of them come to rest. */
  rests: readonly Point[]
  y: number
  /** How far they fly, compared to a throw across the big table. */
  flight: number
  /** How high they bounce and how much they stir up, compared to the same. */
  size: number
  /** How wide something can be that lies under both of them. */
  mat: number
  /** Whether there is something to see for as long as the dice lie there, too. */
  isLit?: boolean
}

const RINGS: Record<Exclude<DiceSet, 'WOOD'>, { width: number; ms: number; opacity: number }> = {
  CREAM: { width: 2, ms: 720, opacity: 1 },
  CERAMIC: { width: 2.4, ms: 860, opacity: 1 },
  DRAGON: { width: 2.5, ms: 780, opacity: 1 },
}
/** The thin line that runs away from below a die where it hits the ground. */
const IMPACT = { width: 1.9, ms: 420, opacity: 0.95 }
const IMPACT_INKS: Record<DiceSet, string> = { CREAM: '#fff0cd', CERAMIC: '#2f86bd', WOOD: '#f3c05e', DRAGON: '#ffd45e' }
/** The top of a bronze drum, which turns under the royal dice for as long as their sum is up. */
const DRUM = { ms: 1350, opacity: 1, turn: 0.8 }
/** How hard each bounce hits, compared to the first. The last one is hardly there. */
const FORCES = [1, 0.62, 0.36]
const EMBERS = ['#ffd98a', '#f0b64a', '#ffe9b8'].map((color) => new Color(color))
const GOLD = ['#ffd45e', '#f2b134', '#fff0b8'].map((color) => new Color(color))
const VERMILION = new Color('#e8452c')

const inks = (...colors: string[]) => colors.map((color) => new Color(color)) as [Color, Color]
/** What rolling dice give off, apart from the plain ones: a stroke behind each of two corners, and grains flung off them. */
const SWIRLS: Partial<Record<DiceSet, { strokes: readonly (readonly [Color, Color])[]; width: number; opacity: number; grains: number; colors: readonly Color[]; weight: number }>> = {
  /** Cobalt and white slip from a wet brush, and drops of them. */
  CERAMIC: { strokes: [inks('#2a5fb0', '#23968a'), inks('#f6fafb', '#9cc0e4')], width: 0.2, opacity: 0.95, grains: 28, colors: ['#2f68bb', '#e9f3fb', '#3aa596'].map((color) => new Color(color)), weight: 3.2 },
  /** A thread of gold and one of shell, and splinters of both. */
  WOOD: { strokes: [inks('#ffd27a', '#d98a2b'), inks('#fbf3e4', '#e6bfae')], width: 0.1, opacity: 1, grains: 30, colors: ['#ffd98a', '#f0b64a', '#f7efe0', '#f0d3c6'].map((color) => new Color(color)), weight: 1.2 },
  /** Gold leaf and vermilion. */
  DRAGON: { strokes: [inks('#ffe596', '#e39b22'), inks('#f2603c', '#a81f16')], width: 0.26, opacity: 1, grains: 40, colors: [...GOLD, ...GOLD, VERMILION], weight: 0.9 },
}
/** How long a corner can be seen on its way, in milliseconds. */
const STROKE_MS = 230
/** While dice turn on their plate: two strokes run around them, and every now and then the light passes over. */
const IDLE = { ms: 4200, turnMs: 4600, reach: 0.44, arc: 2.5, width: 0.13, opacity: 0.95, motes: 18 }
/** The most that can be in the air at a time: a double with the dragon dice. */
const MOST_BITS = 220
/** How fast the air slows them down. */
const DRAG = 2.6
/** The glow of the royal dice, compared to the drum below them, and the rays of a double. */
const GLOW = { width: 1.75, opacity: 0.62, idle: 0.34 }
const RAYS = { width: 2.1, ms: 820, opacity: 1 }

const SUM_MS = 1350
const FADE_MS = 250
/** From then on, the sum has been read, and the camera may look at something else. */
const READ_MS = 800
const JOLT_MS = 240
/** The table gives a short start when a double lies still. */
const DOUBLE_JOLT_MS = 120
/** How dark it is right below a die: they are heavy, and nothing but this says so once they lie still. */
const SHADOW = 0.85

export class DiceCup {
  /** In the coordinates of whoever throws: they stand at +z. */
  readonly root = new Group()
  private readonly ground: Ground
  /** For what lies around the dice: above the tiles as well, which are a little higher than the sea. */
  private readonly floor: number
  private readonly dice: Die[]
  private readonly marks = ringMarks()
  private readonly rings: Ring[]
  private bits: Bit[] = []
  private readonly dust: Points<BufferGeometry, PointsMaterial>
  private readonly glow: Mesh<PlaneGeometry, MeshBasicMaterial>
  private readonly rays: Mesh<PlaneGeometry, MeshBasicMaterial>
  private readonly shine: DiceShine
  private readonly swirl = new DiceSwirl(bristles(), 4)
  /** The sum that comes up above them. */
  private label: Callout | null = null
  private readonly callouts: Callouts
  private values: readonly [number, number] = [1, 1]
  private set: DiceSet = 'CREAM'
  /** Above the two of them, and right between them. */
  private readonly middle = new Vector3()
  private readonly heart = new Vector3()
  /** When both dice lie still. */
  private restsAt = -Infinity
  private endsAt = -Infinity
  /** Nothing but the dice and their sum, for those who prefer less motion. */
  private isPlain = true

  constructor(contact: ReturnType<typeof softSpot>, ground: Ground, callouts: Callouts) {
    this.ground = ground
    this.callouts = callouts
    this.floor = Math.max(ground.y, 0) + 0.004
    this.dice = buildDice().map((mesh, i) => {
      const shadow = groundShadow(contact, 1.25)
      this.root.add(mesh, shadow)
      const rest = ground.rests[i]
      return { mesh, shadow, from: rest, rest, axis: X.clone(), roll: 0, final: new Quaternion(), corner: new Vector3(), landsAt: -Infinity }
    })
    this.shine = new DiceShine(this.dice[0].mesh.material)
    // For each die, one per bounce and a thin one for the two that are heard; the drum, and two around a double.
    this.rings = Array.from({ length: 2 * (FORCES.length + 2) + 3 }, (_, i) => {
      const mesh = buildDecal(this.marks.DOUBLE, '#ffffff', 0, 1)
      // One above the other, all of them below the shadows.
      mesh.position.y = this.floor + i * 0.00025
      return { mesh, startsAt: -Infinity, ms: 1, width: 1, opacity: 1, turn: 0 }
    })
    this.dust = buildSpecks(contact)
    this.glow = buildGlow(this.marks.GLOW)
    this.rays = buildGlow(this.marks.RAYS)
    for (const mesh of [this.glow, this.rays]) mesh.position.y = this.floor
    this.root.add(this.glow, this.rays, ...this.rings.map(({ mesh }) => mesh), this.swirl.mesh, this.dust)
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
      const ways = [1, -1].flatMap((a) => [1, -1].map((b) => new Vector3(1, a, b)))
      const offAxis = (corner: Vector3) => Math.abs(corner.clone().applyQuaternion(die.final).dot(die.axis))
      die.corner = ways.reduce((best, corner) => (offAxis(corner) < offAxis(best) ? corner : best))
      die.corner.setLength(Math.sqrt(3) * (DIE_SIZE / 2 - DIE_ROUNDING) + DIE_ROUNDING)
      die.landsAt = thrownAt + DICE_MS - (1 - i) * 90
    }
    this.restsAt = thrownAt + DICE_MS
    this.endsAt = this.restsAt + SUM_MS
    this.values = values
    this.set = set
    const [{ rest: one }, { rest: other }] = this.dice
    const { y, size } = this.ground
    this.middle.set((one.x + other.x) / 2, y + DIE_SIZE * (1 + size), (one.z + other.z) / 2)
    this.heart.copy(this.middle).setY(y + DIE_SIZE / 2)
    for (const { position } of [this.glow, this.rays]) position.set(this.middle.x, position.y, this.middle.z)
    this.hush()
    for (const ring of this.rings) ring.startsAt = -Infinity
    this.bits = []
    this.isPlain = isCalm()
    if (this.isPlain) return
    if (thrownAt > -Infinity) this.stirUp(set, values[0] === values[1], thrownAt, random)
    if (this.ground.isLit) this.driftUp(set, random)
  }

  /** Brings everything to where it is at `now`. Returns whether anything is still moving. */
  animate(now: number): boolean {
    for (const die of this.dice) this.stepDie(die, now)
    for (const ring of this.rings) stepRing(ring, now)
    this.stepBits(now)
    this.stepLight(now)
    this.stepSwirl(now)
    if (now < this.restsAt || now >= this.endsAt) this.hush()
    else {
      const [one, other] = this.values
      this.label ??= this.callouts.hang({ kind: 'SUM', sum: one + other, isDouble: one === other, set: this.set }, this.root, this.middle)
      this.label.opacity = clamp((this.endsAt - now) / FADE_MS, 0, 1)
    }
    return now < this.endsAt
  }

  /** Takes the sum away. */
  private hush(): void {
    this.callouts.take(this.label)
    this.label = null
  }

  get readAt(): number {
    return this.restsAt + READ_MS
  }

  /** How far the first die to come down shakes the table, or a double that has come to rest: from -1 to 1. */
  joltAt(now: number): number {
    const shake = (since: number, ms: number) => {
      const t = since / ms
      return t > 0 && t < 1 ? Math.sin(t * Math.PI * 4) * (1 - t) ** 2 : 0
    }
    return shake(now - this.hitAt(this.dice[0], 0), JOLT_MS) + (this.values[0] === this.values[1] ? shake(now - this.restsAt, DOUBLE_JOLT_MS) : 0)
  }

  /** Hands back what `release` does not find, because no part of the model wears it at the moment. */
  dispose(): void {
    this.hush()
    this.dust.geometry.dispose()
    this.dust.material.dispose()
    for (const mark of Object.values(this.marks)) mark.dispose()
  }

  private hitAt({ landsAt }: Die, bounce: number): number {
    return landsAt - DICE_MS * (1 - DICE_BOUNCES[bounce])
  }

  /** Where the middle of a die is above the ground. */
  private placeAt({ from, rest, landsAt }: Die, now: number): { x: number; z: number; height: number; left: number; t: number } {
    const t = clamp(1 - (landsAt - now) / DICE_MS, 0, 1)
    const left = (1 - t) ** 2.4
    const height = bounce(t) * this.ground.size
    return { x: lerp(rest.x, from.x, left), z: lerp(rest.z, from.z, left), height, left, t }
  }

  /** Puts `pose` where a die is at that time, and returns how high above the ground. */
  private poseAt(die: Die, now: number, { position, quaternion }: Pick<Object3D, 'position' | 'quaternion'>): number {
    const { x, z, height, left } = this.placeAt(die, now)
    quaternion.setFromAxisAngle(die.axis, -left * die.roll).multiply(die.final)
    // A die standing on an edge has its middle further up than one lying flat.
    up.copy(Y).applyQuaternion(turn.copy(quaternion).invert())
    const corner = Math.abs(up.x) + Math.abs(up.y) + Math.abs(up.z)
    position.set(x, this.ground.y + height + corner * (DIE_SIZE / 2 - DIE_ROUNDING) + DIE_ROUNDING, z)
    return height
  }

  /** Where its `corner` is at that time, or the one across from it. */
  private cornerAt(die: Die, now: number, side: number, to: Vector3): Vector3 {
    this.poseAt(die, now, pose)
    return to.copy(die.corner).multiplyScalar(side).applyQuaternion(pose.quaternion).add(pose.position)
  }

  private stepDie(die: Die, now: number): void {
    const { mesh, shadow } = die
    const height = this.poseAt(die, now, mesh)
    shadow.position.set(mesh.position.x, this.ground.y + 0.008, mesh.position.z)
    // Wide and faint below a die in the air, and gathered below one on the ground.
    shadow.scale.setScalar(1 + height * 0.6)
    ;(shadow.material as MeshBasicMaterial).opacity = SHADOW / (1 + height * 2)
  }

  // ---------- What a throw stirs up ----------

  private stirUp(set: DiceSet, isDouble: boolean, thrownAt: number, random: () => number): void {
    const { y, size: whole, mat } = this.ground
    // Never so small that the dice hide it.
    const wide = Math.max(whole, 0.58)
    const [pool, ways] = [[...this.rings], () => random() - 0.5]
    const spread = (mark: keyof typeof this.marks, at: Point, startsAt: number, look: Pick<Ring, 'width' | 'ms' | 'opacity'> & Partial<Ring>, ink = '#ffffff') => {
      const ring = pool.shift()!
      Object.assign(ring, { startsAt, turn: 0, ...look })
      ring.mesh.position.set(at.x, ring.mesh.position.y, at.z)
      const material = ring.mesh.material as MeshBasicMaterial
      material.map = this.marks[mark]
      material.color.set(ink)
    }
    /** From `off` the place `at`. Lengths are those on the big table. */
    const throwUp = (at: Vector3, off: Vector3, bit: Omit<Bit, 'from'>) =>
      this.bits.push({ ...bit, from: off.multiplyScalar(whole).add(at), speed: bit.speed.multiplyScalar(whole), weight: bit.weight * whole, size: bit.size * wide })
    const pick = (colors: readonly Color[]) => colors[Math.floor(random() * colors.length)]
    const middle = this.middle.clone().setY(y + 0.02)
    // First, so that it lies below all the others.
    if (set === 'DRAGON') spread('DRUM', middle, this.restsAt, { ...DRUM, width: mat })

    for (const die of this.dice) {
      for (const [i, force] of FORCES.entries()) {
        const bornAt = this.hitAt(die, i)
        const { x, z } = this.placeAt(die, bornAt)
        if (set !== 'WOOD') {
          const { width, ms, opacity } = RINGS[set]
          spread(set, { x, z }, bornAt, { width: wide * width * (0.45 + 0.55 * force), ms: ms * (0.6 + 0.4 * force), opacity: opacity * (0.4 + 0.6 * force) })
        }
        if (i < 2) spread('IMPACT', { x, z }, bornAt, { ...IMPACT, width: wide * IMPACT.width * (0.5 + 0.5 * force), opacity: IMPACT.opacity * force }, IMPACT_INKS[set])
        const count = set === 'WOOD' ? 6 * force : set === 'DRAGON' ? 12 * force : 0
        for (let k = 0; k < count; k++) {
          const [angle, pace] = [random() * 7, (0.7 + random() * 1.5) * (0.6 + 0.4 * force)]
          throwUp(new Vector3(x, y + 0.04, z), new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(0.3), {
            bornAt,
            seconds: 0.45 + random() * 0.35,
            // Mostly on in the direction of the throw.
            speed: new Vector3(Math.cos(angle) * pace * 1.5, (1 + random() * 1.5) * (0.5 + 0.5 * force), Math.sin(angle) * pace * 1.5 - 0.5),
            weight: 3,
            size: 0.07 + random() * 0.08,
            color: pick(set === 'WOOD' ? EMBERS : GOLD),
          })
        }
      }
    }
    if (isDouble) {
      for (const [i, width] of [3.6, 4.6].entries()) spread('DOUBLE', middle, this.restsAt + i * 170, { width: whole * width, ms: 900, opacity: 0.95 })
    }
    if (set === 'WOOD') {
      // Specks of dust in the evening light, which take their time around the dice.
      for (let k = 0; k < 18; k++) {
        const angle = (k / 18) * 2 * Math.PI + ways() * 0.5
        throwUp(middle, new Vector3(Math.cos(angle), 0.1 + random() * 0.5, Math.sin(angle)).multiplyScalar(0.8 + random() * 0.6), {
          bornAt: this.restsAt + random() * 300,
          seconds: 0.85 + random() * 0.2,
          speed: new Vector3(-Math.sin(angle) * 0.4, 0.35 + random() * 0.4, Math.cos(angle) * 0.4),
          weight: 0,
          size: 0.08 + random() * 0.08,
          color: pick(EMBERS),
        })
      }
    }
    const swirl = SWIRLS[set]
    // Flung off the corners for as long as the dice are high up, on in the way that these go around.
    for (const die of swirl ? this.dice : []) {
      const { grains, colors, weight } = swirl!
      for (let k = 0; k < grains; k++) {
        const [bornAt, side] = [thrownAt + ((k + random()) / grains) * DICE_MS * DICE_BOUNCES[1], k % 2 ? 1 : -1]
        const at = this.cornerAt(die, bornAt, side, new Vector3())
        const speed = this.cornerAt(die, bornAt + 8, side, new Vector3()).sub(at).setLength(0.9 + random() * 1.5)
        throwUp(at, new Vector3(ways(), ways(), ways()).multiplyScalar(0.16), {
          bornAt,
          seconds: 0.4 + random() * 0.45,
          speed: speed.add(new Vector3(ways() * 0.7, 0.3 + random() * 0.4, ways() * 0.7)),
          weight,
          size: 0.08 + random() * 0.12,
          color: pick(colors),
        })
      }
    }
    // A burst of gold dust around a double of the royal ones, out of the rays below.
    if (set !== 'DRAGON' || !isDouble) return
    for (let k = 0; k < 64; k++) {
      const [angle, pace] = [(k / 64) * 2 * Math.PI + ways() * 0.3, 2 + random() * 2.6]
      throwUp(middle, new Vector3(Math.cos(angle), 0.2, Math.sin(angle)).multiplyScalar(0.55), {
        bornAt: this.restsAt + random() * 60,
        seconds: 0.65 + random() * 0.45,
        speed: new Vector3(Math.cos(angle) * pace, 1.6 + random() * 2.6, Math.sin(angle) * pace),
        weight: 2.2,
        size: 0.09 + random() * 0.15,
        color: k % 4 === 0 ? VERMILION : pick(GOLD),
      })
    }
  }

  /** Grains that rise from around the dice, one after the other, for as long as they lie there. */
  private driftUp(set: DiceSet, random: () => number): void {
    const { colors } = SWIRLS[set] ?? { colors: [] }
    const { size, y } = this.ground
    const since = Math.max(this.restsAt, 0) + 500
    for (let k = 0; colors.length && k < IDLE.motes; k++) {
      const [angle, reach] = [k * 2.4 + random(), (1.3 + random() * 0.5) * size]
      this.bits.push({
        bornAt: since + (k / IDLE.motes) * IDLE.ms,
        every: IDLE.ms,
        seconds: 1.7 + random() * 0.7,
        from: new Vector3(this.middle.x + Math.cos(angle) * reach, y + 0.05 + random() * 0.2, this.middle.z + Math.sin(angle) * reach),
        speed: new Vector3(-Math.sin(angle) * 0.25, 0.75 + random() * 0.5, Math.cos(angle) * 0.25),
        weight: 0,
        size: 0.06 + random() * 0.07,
        color: colors[k % colors.length],
      })
    }
  }

  /** The strokes behind the corners of rolling dice, and those around dice that turn on their plate. */
  private stepSwirl(now: number): void {
    const { swirl, dice, set, ground, middle, restsAt } = this
    swirl.clear()
    const look = SWIRLS[set]
    if (!look || this.isPlain) return
    if (now < restsAt) {
      for (const die of dice) {
        // The slower it rolls, the fainter.
        const pace = Math.min(1, 3.2 * clamp((die.landsAt - now) / DICE_MS, 0, 1) ** 1.4)
        for (const [i, colors] of look.strokes.entries()) {
          swirl.add(colors, look.width, look.opacity * pace, (s, point) => {
            // A little further out than the corner itself, so that the die does not hide it.
            this.cornerAt(die, now - s * STROKE_MS, i ? -1.14 : 1.14, point)
          })
        }
      }
    } else if (ground.isLit) {
      const risen = clamp((now - Math.max(restsAt, 0) - 900) / 900, 0, 1)
      for (const [i, colors] of look.strokes.entries()) {
        const head = (now / IDLE.turnMs + i / 2) * 2 * Math.PI
        swirl.add(colors, IDLE.width, IDLE.opacity * risen, (s, point, side) => {
          side.set(Math.cos(head - s * IDLE.arc), 0, Math.sin(head - s * IDLE.arc))
          point.copy(side).multiplyScalar(ground.mat * IDLE.reach)
          point.add(place.set(middle.x, this.floor + 0.006, middle.z))
        })
      }
    }
  }

  /** The glow around the royal dice, the rays of their double, and the light that passes over any set. */
  private stepLight(now: number): void {
    const { glow, rays, isPlain, ground, restsAt, endsAt, set } = this
    const isRoyal = set === 'DRAGON'
    // It comes with the first die that hits the ground. Where it stays anyway, it does not move.
    const risen = isPlain ? Number(ground.isLit ?? false) : clamp((now - this.hitAt(this.dice[0], 0)) / 420, 0, 1)
    const left = clamp((endsAt - now) / 420, 0, 1)
    glow.material.opacity = isRoyal ? risen * lerp(ground.isLit ? GLOW.idle : 0, GLOW.opacity, left) : 0
    glow.visible = glow.material.opacity > 0
    glow.scale.setScalar(ground.mat * GLOW.width * (0.8 + 0.2 * risen))
    const t = (now - restsAt) / RAYS.ms
    rays.visible = isRoyal && !isPlain && this.values[0] === this.values[1] && t > 0 && t < 1
    rays.scale.setScalar(ground.mat * RAYS.width * (1 - 0.55 * (1 - t) ** 3))
    rays.rotation.y = t * 0.12
    rays.material.opacity = RAYS.opacity * Math.min(t / 0.12, 1) * (1 - t) ** 1.2
    const since = now - Math.max(restsAt, 0)
    // Where the dice turn on their plate, it comes again and again, but not over the plain ones.
    this.shine.pass(set, isPlain ? -1 : ground.isLit && SWIRLS[set] ? since % IDLE.ms : now - restsAt, this.root, this.heart)
  }

  private stepBits(now: number): void {
    const { dust } = this
    const { position, color: colors, breadth } = dust.geometry.attributes
    let count = 0
    for (const { bornAt, seconds, from, speed, weight, size, color, every = Infinity } of this.bits) {
      const age = ((now - bornAt) % every) / 1000
      if (age <= 0 || age >= seconds) continue
      place.copy(from).addScaledVector(speed, (1 - Math.exp(-DRAG * age)) / DRAG)
      position.setXYZ(count, place.x, Math.max(place.y - (weight * age * age) / 2, this.floor + size * 0.2), place.z)
      const t = age / seconds
      colors.setXYZW(count, color.r, color.g, color.b, Math.min(t / 0.15, 1) * (1 - t) ** 1.1)
      breadth.setX(count++, size * (1 - 0.35 * t))
    }
    dust.geometry.setDrawRange(0, count)
    dust.visible = count > 0
    if (count > 0) for (const attribute of [position, colors, breadth]) attribute.needsUpdate = true
  }
}

const [place, up, turn] = [new Vector3(), new Vector3(), new Quaternion()]
const pose = { position: new Vector3(), quaternion: new Quaternion() }

/** Soft round spots, each with a size and a see-through color of its own. */
function buildSpecks(spot: Texture): Points<BufferGeometry, PointsMaterial> {
  const shape = new BufferGeometry()
  for (const [name, size] of [['position', 3], ['color', 4], ['breadth', 1]] as const) shape.setAttribute(name, new BufferAttribute(new Float32Array(MOST_BITS * size), size))
  const material = new PointsMaterial({ map: spot, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float breadth;\n${shader.vertexShader}`.replace(
      'gl_PointSize = size;',
      // In units of the table, whatever the lens.
      'gl_PointSize = size * breadth * projectionMatrix[1][1];',
    )
  }
  const dust = new Points(shape, material)
  dust.frustumCulled = false
  return dust
}

/** Light on the ground, and unlike a decal also around whatever the dice lie on. */
function buildGlow(map: Texture): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
  return new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material)
}

const BOUNCE_HEIGHTS = [2.3, 0.92, 0.34, 0.08]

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

function stepRing({ mesh, startsAt, ms, width, opacity, turn }: Ring, now: number): void {
  const t = (now - startsAt) / ms
  mesh.visible = t > 0 && t < 1
  if (!mesh.visible) return
  mesh.rotation.y = turn * t
  mesh.scale.setScalar(width * (turn ? 1 : 1 - 0.75 * (1 - t) ** 2.6))
  ;(mesh.material as MeshBasicMaterial).opacity = opacity * (turn ? Math.min(t / 0.08, 1, (1 - t) / 0.2) : (1 - t) ** 1.3)
}
