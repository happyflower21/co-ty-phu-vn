import {
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Mesh,
  type MeshBasicMaterial,
  type PerspectiveCamera,
} from 'three'
import type { DiceSet } from '../engine/types'
import { DICE_BOUNCES, DICE_MS } from '../network/pace'
import { ringMarks, sumTag } from './diceTextures'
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

/** A shaving of wood, a flake of gold, a speck of its dust. */
interface Bit {
  bornAt: number
  seconds: number
  from: Vector3
  speed: Vector3
  /** Units per second, per second. */
  weight: number
  size: readonly [width: number, height: number]
  axis: Vector3
  spin: number
  color: Color
}

type Toss = Pick<Bit, 'bornAt' | 'speed' | 'color'> & Partial<Pick<Bit, 'seconds' | 'weight'>> & { width: number; height?: number }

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
}

const RINGS: Record<Exclude<DiceSet, 'WOOD'>, { width: number; ms: number; opacity: number }> = {
  CREAM: { width: 2, ms: 720, opacity: 1 },
  CERAMIC: { width: 2.4, ms: 860, opacity: 1 },
  DRAGON: { width: 2.5, ms: 780, opacity: 1 },
}
/** The top of a bronze drum, which turns under the royal dice for as long as their sum is up. */
const DRUM = { ms: 1350, opacity: 1, turn: 0.8 }
/** How hard each bounce hits, compared to the first. The last one is hardly there. */
const FORCES = [1, 0.62, 0.36]
const SHAVINGS = ['#f0c465', '#e0a445', '#f7dfa0'].map((color) => new Color(color))
const GOLD = ['#f4ca5c', '#e3a938', '#ffe6a3'].map((color) => new Color(color))
const VERMILION = new Color('#d5331f')
/** The most that can be in the air at a time: a double with the dragon dice. */
const MOST_BITS = 260

const TAG_MS = 1350
const FADE_MS = 330
/** From then on, the sum has been read, and the camera may look at something else. */
const READ_MS = 800
const JOLT_MS = 240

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
  private readonly swarm: InstancedMesh
  private readonly tag = sumTag()
  private readonly label: Sprite
  /** When both dice lie still. */
  private restsAt = -Infinity
  private endsAt = -Infinity
  /** Nothing but the dice and their sum, for those who prefer less motion. */
  private isPlain = true

  constructor(contact: ReturnType<typeof softSpot>, ground: Ground) {
    this.ground = ground
    this.floor = Math.max(ground.y, 0) + 0.004
    this.dice = buildDice().map((mesh, i) => {
      const shadow = groundShadow(contact, 1.05)
      this.root.add(mesh, shadow)
      const rest = ground.rests[i]
      return { mesh, shadow, from: rest, rest, axis: X.clone(), roll: 0, final: new Quaternion(), landsAt: -Infinity }
    })
    this.rings = Array.from({ length: 2 * FORCES.length + 3 }, (_, i) => {
      const mesh = buildDecal(this.marks.DOUBLE, '#ffffff', 0, 1)
      // One above the other, all of them below the shadows.
      mesh.position.y = this.floor + i * 0.0004
      return { mesh, startsAt: -Infinity, ms: 1, width: 1, opacity: 1, turn: 0 }
    })
    const flake = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.42, metalness: 0.35 })
    this.swarm = new InstancedMesh(new PlaneGeometry(1, 1), flake, MOST_BITS)
    // From the start, because a mesh without colors needs another shader.
    this.swarm.setColorAt(0, VERMILION)
    this.swarm.frustumCulled = false
    this.label = new Sprite(
      new SpriteMaterial({ map: this.tag.map, sizeAttenuation: false, depthTest: false, fog: false, toneMapped: false }),
    )
    this.label.center.set(0.5, 0)
    this.label.renderOrder = 9
    this.label.position.y = ground.y + DIE_SIZE * (1 + ground.size)
    this.label.onBeforeRender = (renderer, _, camera) => {
      // 64 pixels high on every screen, whatever lens the camera uses at the moment.
      const { fov } = camera as PerspectiveCamera
      const height = (2 * Math.tan(MathUtils.degToRad(fov / 2)) * 64) / renderer.domElement.clientHeight
      this.label.scale.set(height * 4, height, 1).multiplyScalar(this.label.userData.pop)
      this.label.updateMatrixWorld()
    }
    this.root.add(...this.rings.map(({ mesh }) => mesh), this.swarm, this.label)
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
    this.endsAt = this.restsAt + TAG_MS
    this.tag.write(values)
    this.label.position.x = (this.dice[0].rest.x + this.dice[1].rest.x) / 2
    this.label.position.z = (this.dice[0].rest.z + this.dice[1].rest.z) / 2
    for (const ring of this.rings) ring.startsAt = -Infinity
    this.bits = []
    this.isPlain = isCalm()
    if (thrownAt > -Infinity && !this.isPlain) this.stirUp(set, values[0] === values[1], thrownAt, random)
  }

  /** Brings everything to where it is at `now`. Returns whether anything is still moving. */
  animate(now: number): boolean {
    for (const die of this.dice) this.stepDie(die, now)
    for (const ring of this.rings) stepRing(ring, now)
    this.stepBits(now)
    const since = now - this.restsAt
    const { label } = this
    label.visible = since >= 0 && since < TAG_MS
    label.material.opacity = clamp((TAG_MS - since) / FADE_MS, 0, 1)
    // Jumps up a little too far, and settles.
    const t = this.isPlain ? 1 : clamp(since / 260, 0, 1)
    label.userData.pop = 1 + 0.45 * Math.sin(t * Math.PI) * (1 - t) - 0.5 * (1 - t) ** 3
    return now < this.endsAt
  }

  get readAt(): number {
    return this.restsAt + READ_MS
  }

  /** How far the first die to come down shakes the table, from -1 to 1. */
  joltAt(now: number): number {
    const t = (now - this.hitAt(this.dice[0], 0)) / JOLT_MS
    return t > 0 && t < 1 ? Math.sin(t * Math.PI * 4) * (1 - t) ** 2 : 0
  }

  /** Hands back what `release` does not find, because no part of the model wears it at the moment. */
  dispose(): void {
    this.swarm.dispose()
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

  private stepDie(die: Die, now: number): void {
    const { mesh, shadow, axis, roll, final } = die
    const { x, z, height, left } = this.placeAt(die, now)
    mesh.quaternion.setFromAxisAngle(axis, -left * roll).multiply(final)
    // A die standing on an edge has its middle further up than one lying flat.
    up.copy(Y).applyQuaternion(mesh.quaternion.clone().invert())
    const corner = Math.abs(up.x) + Math.abs(up.y) + Math.abs(up.z)
    const { y } = this.ground
    mesh.position.set(x, y + height + corner * (DIE_SIZE / 2 - DIE_ROUNDING) + DIE_ROUNDING, z)
    shadow.position.set(x, y + 0.008, z)
    shadow.scale.setScalar(1 + height * 0.4)
    ;(shadow.material as MeshBasicMaterial).opacity = 0.6 / (1 + height * 2)
  }

  // ---------- What a throw stirs up ----------

  private stirUp(set: DiceSet, isDouble: boolean, thrownAt: number, random: () => number): void {
    const { y, size: whole, mat } = this.ground
    // Never so small that the dice hide it.
    const wide = Math.max(whole, 0.65)
    const [pool, ways] = [[...this.rings], () => random() - 0.5]
    const spread = (mark: keyof typeof this.marks, at: Point, startsAt: number, look: Pick<Ring, 'width' | 'ms' | 'opacity'> & Partial<Ring>) => {
      const ring = pool.shift()!
      Object.assign(ring, { startsAt, turn: 0, ...look })
      ring.mesh.position.set(at.x, ring.mesh.position.y, at.z)
      ;(ring.mesh.material as MeshBasicMaterial).map = this.marks[mark]
    }
    /** From somewhere near `at`. Lengths are those on the big table. */
    const throwUp = (at: Vector3, off: Vector3, { speed, weight = 9, width, height = width, ...bit }: Toss) =>
      this.bits.push({
        seconds: 0.5 + random() * 0.4,
        from: off.multiplyScalar(whole).add(at),
        speed: speed.multiplyScalar(whole),
        weight: weight * whole,
        size: [width * whole, height * whole],
        axis: new Vector3(ways(), ways(), ways()).normalize(),
        spin: 8 + random() * 14,
        ...bit,
      })
    const pick = (colors: readonly Color[]) => colors[Math.floor(random() * colors.length)]
    const middle = this.label.position.clone().setY(y + 0.02)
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
        const count = set === 'WOOD' ? 20 * force : set === 'DRAGON' ? 14 * force : 0
        for (let k = 0; k < count; k++) {
          const [angle, pace] = [random() * 7, (0.7 + random() * 1.5) * (0.6 + 0.4 * force)]
          throwUp(new Vector3(x, y + 0.02, z), new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(0.25), {
            bornAt,
            // Mostly on in the direction of the throw.
            speed: new Vector3(Math.cos(angle) * pace, (1.6 + random() * 2.2) * (0.5 + 0.5 * force), Math.sin(angle) * pace - 0.5),
            color: pick(set === 'WOOD' ? SHAVINGS : GOLD),
            ...(set === 'WOOD' ? { width: 0.055, height: 0.17 + random() * 0.09 } : { width: 0.08 + random() * 0.04 }),
          })
        }
      }
    }
    if (isDouble) {
      for (const [i, width] of [3.6, 4.6].entries()) spread('DOUBLE', middle, this.restsAt + i * 170, { width: wide * width, ms: 900, opacity: 0.95 })
    }
    if (set !== 'DRAGON') return

    // A trail of gold dust and torn gold leaf, for as long as the dice are high up.
    for (const die of this.dice) {
      for (let k = 0; k < 44; k++) {
        const bornAt = thrownAt + (k / 44) * DICE_MS * DICE_BOUNCES[1]
        const { x, z, height } = this.placeAt(die, bornAt)
        const isLeaf = k % 3 === 0
        throwUp(new Vector3(x, y + height + DIE_SIZE / 2, z), new Vector3(ways(), ways(), ways()).multiplyScalar(0.6), {
          bornAt,
          speed: new Vector3(ways() * 0.5, 0.2 + random() * 0.5, ways() * 0.5),
          weight: isLeaf ? 2.6 : 1.4,
          seconds: 0.6 + random() * 0.5,
          color: k % 6 === 0 ? VERMILION : pick(GOLD),
          ...(isLeaf ? { width: 0.11, height: 0.16 } : { width: 0.07 }),
        })
      }
    }
    // And a flourish of red and gold when they have come to rest.
    const petals = isDouble ? 60 : 30
    for (let k = 0; k < petals; k++) {
      const [angle, pace] = [(k / petals) * 2 * Math.PI + ways() * 0.3, 0.8 + random() * (isDouble ? 1.9 : 1.1)]
      throwUp(middle, new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(0.7), {
        bornAt: this.restsAt + (k % 2) * 60,
        speed: new Vector3(Math.cos(angle) * pace, 2 + random() * (isDouble ? 2.4 : 1.5), Math.sin(angle) * pace),
        weight: 6.4,
        seconds: 0.8 + random() * 0.45,
        color: k % 2 ? VERMILION : pick(GOLD),
        width: 0.1,
        height: 0.16,
      })
    }
  }

  private stepBits(now: number): void {
    const { swarm } = this
    const floor = this.floor + 0.008
    let count = 0
    for (const { bornAt, seconds, from, speed, weight, size, axis, spin, color } of this.bits) {
      const age = (now - bornAt) / 1000
      if (age <= 0 || age >= seconds) continue
      // Whatever has come down stays where it is.
      const fall = (speed.y + Math.sqrt(speed.y ** 2 + 2 * weight * Math.max(from.y - floor, 0))) / weight
      const t = Math.min(age, fall)
      place.copy(from).addScaledVector(speed, t)
      place.y = Math.max(place.y - (weight * t * t) / 2, floor)
      turn.setFromAxisAngle(axis, spin * t)
      const grown = Math.min(age / 0.05, 1, (seconds - age) / 0.22)
      swarm.setMatrixAt(count, matrix.compose(place, turn, stretch.set(size[0] * grown, size[1] * grown, 1)))
      swarm.setColorAt(count++, color)
    }
    swarm.count = count
    swarm.visible = count > 0
    if (count === 0) return
    swarm.instanceMatrix.needsUpdate = true
    swarm.instanceColor!.needsUpdate = true
  }
}

const [place, turn, stretch, matrix, up] = [new Vector3(), new Quaternion(), new Vector3(), new Matrix4(), new Vector3()]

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

function stepRing({ mesh, startsAt, ms, width, opacity, turn }: Ring, now: number): void {
  const t = (now - startsAt) / ms
  mesh.visible = t > 0 && t < 1
  if (!mesh.visible) return
  mesh.rotation.y = turn * t
  mesh.scale.setScalar(width * (turn ? 1 : 1 - 0.75 * (1 - t) ** 2.6))
  ;(mesh.material as MeshBasicMaterial).opacity = opacity * (turn ? Math.min(t / 0.08, 1, (1 - t) / 0.2) : (1 - t) ** 1.3)
}
