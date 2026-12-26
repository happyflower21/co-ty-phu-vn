import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Triangle,
  TubeGeometry,
  Vector2,
  Vector3,
  Shape,
  type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Paints } from './paints'

export type Vec = readonly [x: number, y: number, z: number]

interface Look {
  /** Multiplied with the texture, if the material has one. */
  color?: string
  /** Euler angles. */
  turn?: Vec
  /** Lies or stands on something, so that only its upper part can be seen. */
  isMound?: boolean
  /** Only throws a shadow, for something that is drawn elsewhere. */
  isShade?: boolean
}

interface Cut {
  bevel?: number
  /** Widens the shape on all sides. */
  grow?: number
  /** Segments per curve. */
  curve?: number
  upright?: boolean
}

/**
 * A flat shape cut out of a sheet. It lies on the ground with the shape's y axis pointing away from
 * the viewer, or stands upright facing them.
 */
export function cutSheet(shape: Shape, thickness: number, { bevel = 0, grow = 0, curve = 6, upright }: Cut = {}): BufferGeometry {
  const cut = new ExtrudeGeometry(shape, {
    depth: thickness - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: grow - bevel,
    bevelSegments: 1,
    curveSegments: curve,
  })
  cut.translate(0, 0, bevel)
  return upright ? cut : cut.rotateX(-Math.PI / 2)
}

/** Seen from above, with y pointing away from the viewer. */
export function roundedRect(width: number, height: number, radius: number): Shape {
  const [x, y] = [width / 2, height / 2]
  const shape = new Shape()
  shape.moveTo(-x + radius, -y).lineTo(x - radius, -y).quadraticCurveTo(x, -y, x, -y + radius)
  shape.lineTo(x, y - radius).quadraticCurveTo(x, y, x - radius, y)
  shape.lineTo(-x + radius, y).quadraticCurveTo(-x, y, -x, y - radius)
  shape.lineTo(-x, -y + radius).quadraticCurveTo(-x, -y, -x + radius, -y)
  return shape
}

/** `color` with this share of another one in it. */
export const mixed = (color: string, other: string, share: number): string =>
  `#${new Color(color).lerp(new Color(other), share).getHexString()}`

const UP = new Vector3(0, 1, 0)

/**
 * How far a curve may be from the true one, in the units of the board. In the default view, this is half a pixel.
 * What is only seen from further away can do with more, and what is looked at closely needs less.
 */
const TOLERANCE = 0.006
/** For whatever fills a picture of its own. */
export const CLOSE_UP = 0.001

/** The sides of a box, in three's order. */
const BOTTOM = 3
export const [RIGHT, LEFT, TOP, FRONT, BACK] = [0, 1, 2, 4, 5]
/** All around, but neither above nor below. */
export const WALLS = [RIGHT, LEFT, FRONT, BACK]

/** Nobody can look at the table from below, so whatever faces down like this is never seen. */
const DOWN = -0.97
/** The same for the upper part of a mound. */
const MOUND = -0.35

/** Where the sun is, seen from the middle of the board. */
export const SUNS = { day: [-11, 17, 9], dusk: [-14, 11.5, 8] } as const satisfies Record<string, Vec>
/** It shines on whatever faces up like this at any time, no matter which way a model is turned. */
const LIT = 0.9

/**
 * Leaves out all triangles that face down more than `limit`, and those that have no size at all. The others are sorted:
 * first those that are only there for the shadow, then those that are seen as well, and last those without a shadow.
 * Shadows are drawn with the sides that the sun does not shine on. `suns`: the ways to it, for what never turns.
 */
export function prune(shape: BufferGeometry, limit = DOWN, isCasting = false, suns?: readonly Vector3[]): void {
  const { index, attributes: { position } } = shape
  const corner = (i: number) => (index ? index.getX(i) : i)
  const [triangle, normal] = [new Triangle(), new Vector3()]
  const [hidden, both, seen]: number[][] = [[], [], []]
  for (let i = 0; i < (index ?? position).count; i += 3) {
    const corners = [corner(i), corner(i + 1), corner(i + 2)] as const
    triangle.setFromAttributeAndIndices(position, ...corners).getNormal(normal)
    if (normal.lengthSq() === 0) continue
    const isLit = suns ? suns.every((sun) => normal.dot(sun) > 0.05) : normal.y > LIT
    const hasShadow = isCasting && !isLit
    if (normal.y >= limit) (hasShadow ? both : seen).push(...corners)
    // The lower part of a mound lies on something, and light never gets there.
    else if (hasShadow && limit !== MOUND) hidden.push(...corners)
  }
  shape.setIndex([...hidden, ...both, ...seen])
  Object.assign(shape.userData, { hidden: hidden.length, casting: hidden.length + both.length })
}

/** Where `prune` has put what: from 0 to `casting` it throws a shadow, from `hidden` on it is seen. */
const partsOf = ({ index, userData }: BufferGeometry): { hidden: number; casting: number } => ({ hidden: 0, casting: index!.count, ...userData })

/** A mesh that only draws into the shadow map what belongs there, and into the picture what can be seen. Copies of it do the same. */
export class Piece extends Mesh<BufferGeometry, Material> {
  override onBeforeShadow(...[, , , , shape]: Parameters<Mesh['onBeforeShadow']>): void {
    shape.setDrawRange(0, partsOf(shape).casting)
  }

  override onAfterShadow(...[, , , , shape]: Parameters<Mesh['onAfterShadow']>): void {
    shape.setDrawRange(partsOf(shape).hidden, Infinity)
  }
}

/** One shape out of many of the same kind, sorted like each of them. */
export function joined(shapes: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(shapes)
  const { array } = whole.index!
  const sorted = array.slice()
  const ends: number[] = []
  let at = 0
  for (const part of [0, 1, 2]) {
    let from = 0
    for (const shape of shapes) {
      const { hidden, casting } = partsOf(shape)
      const { count } = shape.index!
      const [start, end] = [[0, hidden], [hidden, casting], [casting, count]][part]
      sorted.set(array.subarray(from + start, from + end), at)
      at += end - start
      from += count
    }
    ends.push(at)
  }
  whole.index!.array = sorted
  whole.userData = { hidden: ends[0], casting: ends[1] }
  whole.setDrawRange(ends[0], Infinity)
  return whole
}

/**
 * A model made from simple shapes, the way one works with clay: every piece gets a material, a color
 * and a place. In the end all pieces of one material become a single mesh, however many there were,
 * so a whole street costs the graphics card no more than a few boxes.
 */
export class Kit {
  private readonly pieces = new Map<Material, BufferGeometry[]>()
  readonly tolerance: number
  private frame = new Matrix4()
  private isCasting = true

  constructor(tolerance = TOLERANCE) {
    this.tolerance = tolerance
  }

  /** As many as it takes for a circle to look round, but no more than `most`: a pyramid stays one. */
  private sides(radius: number, most: number, least = 4): number {
    const flat = this.tolerance / (radius * this.frame.getMaxScaleOnAxis())
    return Math.min(Math.max(Math.ceil(Math.PI / Math.acos(Math.max(1 - flat, 0))), least), most)
  }

  /** The same for a part of a circle, which it goes around by `angle`. */
  arc(radius: number, angle: number): number {
    return Math.ceil((this.sides(radius, 64) * angle) / (2 * Math.PI))
  }

  /** Whatever `work` adds is moved, turned and scaled as one. */
  within(at: Vec, turn: number, size: number, work: () => void): void {
    const outer = this.frame
    const turned = new Quaternion().setFromAxisAngle(UP, turn)
    this.frame = outer.clone().multiply(new Matrix4().compose(new Vector3(...at), turned, new Vector3(size, size, size)))
    work()
    this.frame = outer
  }

  /** Nothing that `work` adds throws a shadow: it lies flat, sits right on something that does, or is too far away. */
  withoutShadow(work: () => void): void {
    const wasCasting = this.isCasting
    this.isCasting = false
    work()
    this.isCasting = wasCasting
  }

  /** Takes over `shape`, which must not be used for anything else. */
  put(material: Material, shape: BufferGeometry, at: Vec, { color = '#ffffff', turn = [0, 0, 0], isMound, isShade }: Look = {}): void {
    const turned = new Quaternion().setFromEuler(new Euler(...turn))
    shape.applyMatrix4(new Matrix4().compose(new Vector3(...at), turned, new Vector3(1, 1, 1)).premultiply(this.frame))
    const { count } = shape.attributes.position
    const { r, g, b } = new Color(color)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i)
    shape.setAttribute('color', new BufferAttribute(colors, 3))
    // Some of three's shapes come without an index, and shapes can only be merged when all are alike.
    if (!shape.index) shape.setIndex(Array.from({ length: count }, (_, i) => i))
    shape.computeBoundingBox()
    // The shadow of anything smaller would be lost between two dots of the shadow map.
    const isTiny = Math.max(...shape.boundingBox!.getSize(new Vector3())) < 25 * this.tolerance
    Object.assign(shape.userData, { isCasting: this.isCasting && !isTiny, limit: isShade ? Infinity : isMound ? MOUND : DOWN })
    this.of(material).push(shape)
  }

  private of(material: Material): BufferGeometry[] {
    const shapes = this.pieces.get(material) ?? []
    this.pieces.set(material, shapes)
    return shapes
  }

  // `at` is the middle of the underside for blocks and columns, so that things can be stacked.

  /** `only`: the sides that can be seen, for what is mostly hidden. Its shadow needs the underside as well. */
  box(material: Material, [w, h, d]: Vec, [x, y, z]: Vec, look?: Look & { soft?: number; only?: readonly number[] }): void {
    // Rounded edges cost nine times the triangles, so only pieces large enough to show them get any.
    const soft = look?.only || Math.min(w, h, d) < 0.025 ? 0 : (look?.soft ?? Math.min(w, h, d) * 0.12)
    const isRound = soft > 4 * this.tolerance
    const shape = isRound ? new RoundedBoxGeometry(w, h, d, Math.ceil(this.sides(soft, 24) / 10), soft) : new BoxGeometry(w, h, d)
    if (look?.only) shape.setIndex([...shape.index!.array].filter((_, i) => [...look.only!, this.isCasting && BOTTOM].includes(Math.floor(i / 6))))
    const { perUnit, isBand } = material.userData
    if (perUnit || isBand) {
      // Each side comes with one whole picture on it. Wood should keep its grain instead, and differ
      // from the next plank. A band keeps its pattern square, and repeats it from the middle outwards.
      const { uv } = shape.attributes
      const sides = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
      for (let i = 0; i < uv.count; i++) {
        const [across, up] = sides[Math.floor((i / uv.count) * 6)]
        if (isBand) uv.setX(i, ((uv.getX(i) - 0.5) * across) / up + 0.5)
        else uv.setXY(i, uv.getX(i) * across * perUnit + x * 0.37, uv.getY(i) * up * perUnit + z * 0.61 + y)
      }
    }
    this.put(material, shape, [x, y + h / 2, z], look)
  }

  /** `isOpen`: both ends are out of sight, inside of something else. */
  column(
    material: Material,
    [top, bottom, h]: readonly [topRadius: number, bottomRadius: number, height: number],
    [x, y, z]: Vec,
    look?: Look & { sides?: number; isOpen?: boolean },
  ): void {
    const sides = this.sides(Math.max(top, bottom), look?.sides ?? 24)
    this.put(material, new CylinderGeometry(top < this.tolerance ? 0 : top, bottom, h, sides, 1, look?.isOpen), [x, y + h / 2, z], look)
  }

  /** `radius` can differ per axis, for eggs and pebbles. */
  ball(material: Material, radius: number | Vec, at: Vec, look?: Look & { detail?: number }): void {
    const [x, y, z] = typeof radius === 'number' ? [radius, radius, radius] : radius
    // A petal is narrow and a pebble flat: the middle one of the three tells how round either looks.
    const detail = this.sides([x, y, z].toSorted((a, b) => a - b)[1], look?.detail ?? 24)
    let shape: BufferGeometry
    if (detail > 6) shape = new SphereGeometry(1, detail, 2 * Math.ceil(this.sides(y, detail) / 4))
    else {
      // For the same number of triangles, these are rounder.
      shape = detail > 4 ? new IcosahedronGeometry() : new OctahedronGeometry()
      shape.setAttribute('normal', shape.attributes.position.clone())
    }
    this.put(material, shape.scale(x, y, z), at, look)
  }

  ring(material: Material, radius: number, thickness: number, at: Vec, look?: Look & { sides?: number }): void {
    this.put(material, new TorusGeometry(radius, thickness, this.sides(thickness, 8, 3), this.sides(radius, look?.sides ?? 48)), at, look)
  }

  /** Turned on a lathe from its outline, bottom to top. */
  turned(
    material: Material,
    outline: readonly (readonly [radius: number, y: number])[],
    at: Vec,
    look?: Look & { sides?: number },
  ): void {
    const points = outline.map(([radius, y]) => new Vector2(radius, y))
    this.put(material, new LatheGeometry(points, this.sides(Math.max(...points.map(({ x }) => x)), look?.sides ?? 96)), at, look)
  }

  /** A bent rod through all of `points`. */
  rod(material: Material, points: readonly Vec[], radius: number, look?: Look & { sides?: number; closed?: boolean }): void {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), look?.closed)
    let steps = look?.closed ? points.length : points.length - 1
    while (steps > 1 && steps < points.length * 4 && this.strays(curve, steps)) steps *= 2
    this.put(material, new TubeGeometry(curve, steps, radius, this.sides(radius, look?.sides ?? 12, 3), look?.closed), [0, 0, 0], look)
    // Nobody can look into one as thin as a thread.
    if (look?.closed || radius * this.frame.getMaxScaleOnAxis() < 3 * this.tolerance) return
    for (const end of [points[0], points.at(-1)!]) this.ball(material, radius, end, { ...look, detail: Math.min(look?.sides ?? 7, 7) })
  }

  /** How many straight pieces it takes for a line that bends by `bend` in all. */
  steps(bend: number, most: number): number {
    return Math.min(Math.ceil(Math.sqrt((bend * this.frame.getMaxScaleOnAxis()) / this.tolerance)), most)
  }

  /** Whether that many straight pieces are too few for a curve. */
  private strays(curve: CatmullRomCurve3, steps: number): boolean {
    const joints = curve.getSpacedPoints(steps)
    const most = this.tolerance / this.frame.getMaxScaleOnAxis()
    return joints.slice(1).some((to, i) => to.clone().add(joints[i]).multiplyScalar(0.5).distanceTo(curve.getPointAt((i + 0.5) / steps)) > most)
  }

  /** See `cutSheet`. */
  sheet(material: Material, shape: Shape, thickness: number, at: Vec, look?: Look & Cut): void {
    this.put(material, cutSheet(shape, thickness, look), at, look)
  }

  /** Takes over all pieces of another kit, moved and turned as one. */
  add(other: Kit, at: Vec, turn: Vec): void {
    const moved = new Matrix4()
      .compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1))
      .premultiply(this.frame)
    for (const [material, shapes] of other.pieces) {
      for (const shape of shapes) shape.applyMatrix4(moved)
      this.of(material).push(...shapes)
    }
  }

  /** One mesh per material. The kit is empty afterwards. `yaw`: which way the model will always be turned in the scene, if it never moves. */
  build(yaw?: number): Group {
    const model = new Group()
    const suns = yaw === undefined ? undefined : Object.values(SUNS).map((at) => new Vector3(...at).normalize().applyAxisAngle(UP, -yaw))
    for (const [material, shapes] of this.pieces) {
      for (const shape of shapes) prune(shape, shape.userData.limit, shape.userData.isCasting, suns)
      const mesh = new Piece(joined(shapes), material)
      Object.assign(mesh, { castShadow: mesh.geometry.userData.casting > 0, receiveShadow: true })
      model.add(mesh)
    }
    this.pieces.clear()
    return model
  }
}

// ---------- Roofs ----------

interface RoofLook {
  /** Of glazed tiles; plain ones are brick red. */
  color?: string
}

interface SweptRoof extends RoofLook {
  /** Length of the ridge relative to the eaves. */
  ridge?: number
  /** How far the corners sweep up. */
  lift?: number
  /** Rows of tiles per unit. */
  rows?: number
}

const RIDGE_PLASTER = '#e8d7b4'

/** Tiles, and the wood, eaves and ridge that go with them. */
const roofing = ({ roof, shingles }: Paints, color?: string) =>
  color
    ? { paint: shingles, look: { color }, wood: mixed(color, '#1c0f06', 0.6), eaves: mixed(color, '#1c0f06', 0.35), ridge: mixed(color, '#fff1d0', 0.22) }
    : { paint: roof, look: {}, wood: '#7a3a22', eaves: '#8d4426', ridge: '#c9714b' }

/**
 * The roof of a communal house or temple: slopes that sag a little and corners that sweep upwards.
 * `at` is the middle of the eaves.
 */
export function sweptRoof(
  kit: Kit,
  paints: Paints,
  [width, rise, depth]: Vec,
  at: Vec,
  { ridge = 0.55, lift = rise * 0.45, rows = 8, color }: SweptRoof = {},
): void {
  const { paint, look, wood, eaves: eavesColor } = roofing(paints, color)
  const thickness = Math.min(width, depth) * 0.045
  // Sides: front, right, back, left. `along` goes from corner to corner, `down` from ridge to eaves.
  const point = (side: number, along: number, down: number): [number, number, number] => {
    const sign = side < 2 ? 1 : -1
    const corner = down ** 3 * Math.abs(along) ** 5
    const reach = 1 + 0.07 * corner
    const y = rise * Math.max(1 - down, 0) ** 1.55 + lift * corner
    const long = MathUtils.lerp(ridge, 1, down) * (width / 2)
    const short = down * (depth / 2)
    return side % 2 === 0 ? [along * long * reach, y, sign * short * reach] : [sign * long * reach, y, along * short * reach]
  }
  const columns = 2 * kit.steps(0.35 * lift, 6)
  /** From corner to corner, closer together towards the corners, which is where it bends. */
  const alongs = Array.from({ length: columns + 1 }, (_, i) => {
    const t = (i / columns) * 2 - 1
    return Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.5)
  })
  const steps = Math.max(kit.steps(0.1 * rise + 0.4 * lift, 6), 2)
  /** `drop`: how far below the tiles. Without `lines`, it is the board along the eaves, which is that high. */
  const slope = (side: number, drop: number, isUnderside: boolean, lines: number) => {
    const [positions, uvs, index]: [number[], number[], number[]] = [[], [], []]
    const length = side % 2 === 0 ? width : depth
    const height = Math.hypot(rise, side % 2 === 0 ? depth / 2 : (width * (1 - ridge)) / 2)
    const last = lines || 1
    for (let line = 0; line <= last; line++) {
      for (let column = 0; column <= columns; column++) {
        const [along, down] = [alongs[column], lines ? line / lines : 1]
        const [x, y, z] = point(side, along, down)
        positions.push(x, y - (lines ? drop : line * drop), z)
        uvs.push((along * length * rows) / 16, ((1 - down) * height * rows) / 8)
        if (line === last || column === columns) continue
        const a = line * (columns + 1) + column
        const [b, c, d] = [a + 1, a + columns + 1, a + columns + 2]
        const isFlipped = (side === 1 || side === 2) !== isUnderside
        index.push(...(isFlipped ? [a, b, c, b, d, c] : [a, c, b, b, c, d]))
      }
    }
    const shape = new BufferGeometry()
    shape.setAttribute('position', new Float32BufferAttribute(positions, 3))
    shape.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    shape.setIndex(index)
    shape.computeVertexNormals()
    return shape
  }
  for (let side = 0; side < 4; side++) {
    // The underside throws the shadow for all of it. Bent as well, or it would come out through the tiles.
    kit.put(paints.clay, slope(side, thickness, true, Math.ceil(steps / 2)), at, { color: wood })
    kit.withoutShadow(() => {
      kit.put(paint, slope(side, 0, false, steps), at, look)
      kit.put(paints.clay, slope(side, thickness * 1.25, false, 0), at, { color: eavesColor })
    })
  }
  const shift = ([x, y, z]: Vec): Vec => [x + at[0], y + at[1], z + at[2]]
  kit.withoutShadow(() => {
    for (const side of [0, 2]) {
      for (const along of [-1, 1]) {
        // Past the eaves, where the same curve keeps rising: the horn at each corner.
        const hip = [0, 0.55, 1.12].map((down) => shift(point(side, along, down)))
        kit.rod(paints.clay, hip, thickness * 0.55, { color: RIDGE_PLASTER, sides: 4 })
      }
    }
    const end = (ridge * width) / 2
    kit.rod(paints.clay, [shift([-end, rise * 1.07, 0]), shift([0, rise, 0]), shift([end, rise * 1.07, 0])], thickness * 0.8, {
      color: RIDGE_PLASTER,
      sides: 4,
    })
  })
}

/** An ordinary house roof with its ridge along x. `at` is the middle of the eaves. */
export function gableRoof(
  kit: Kit,
  paints: Paints,
  [width, rise, depth]: Vec,
  at: Vec,
  { rows, color }: RoofLook & { rows: number },
): void {
  const { paint, look, ridge } = roofing(paints, color)
  const length = Math.hypot(rise, depth / 2)
  const tilt = Math.atan2(rise, depth / 2)
  const thickness = length * 0.09
  for (const side of [1, -1]) {
    const plate = new BoxGeometry(width, thickness, length)
    // Box faces come with one whole texture each; tiles should keep their size instead.
    const { uv } = plate.attributes
    for (let i = 0; i < uv.count; i++) {
      const uphill = side === 1 ? uv.getY(i) : 1 - uv.getY(i)
      uv.setXY(i, (uv.getX(i) * width * rows) / 8, (uphill * length * rows) / 8)
    }
    kit.put(paint, plate, [at[0], at[1] + rise / 2, at[2] + (side * depth) / 4], { ...look, turn: [side * tilt, 0, 0] })
  }
  const end = width / 2
  kit.withoutShadow(() =>
    kit.rod(paints.clay, [[at[0] - end, at[1] + rise, at[2]], [at[0] + end, at[1] + rise, at[2]]], thickness * 0.8, { color: ridge, sides: 6, isMound: true }),
  )
}
