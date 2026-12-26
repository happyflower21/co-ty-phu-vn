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
  LatheGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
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
export function cutSheet(shape: Shape, thickness: number, { bevel = 0, grow = 0, curve = 10, upright }: Cut = {}): BufferGeometry {
  const cut = new ExtrudeGeometry(shape, {
    depth: thickness - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: grow - bevel,
    bevelSegments: 2,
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

/** Which part of a shape throws a shadow: that many of its corners, counted from the first one. */
export const castingOf = ({ index, userData }: BufferGeometry): number => userData.casting ?? index!.count

/** A mesh that only draws that part into the shadow map. Copies of it do the same. */
export class Piece extends Mesh<BufferGeometry, Material> {
  override onBeforeShadow(...[, , , , shape]: Parameters<Mesh['onBeforeShadow']>): void {
    shape.setDrawRange(0, castingOf(shape))
  }

  override onAfterShadow(...[, , , , shape]: Parameters<Mesh['onAfterShadow']>): void {
    shape.setDrawRange(0, Infinity)
  }
}

/** One shape out of many of the same kind, with everything that throws a shadow in front. */
export function joined(shapes: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(shapes)
  const { array } = whole.index!
  const [casting, others]: (typeof array)[][] = [[], []]
  let from = 0
  for (const shape of shapes) {
    const [middle, to] = [from + castingOf(shape), from + shape.index!.count]
    casting.push(array.subarray(from, middle))
    others.push(array.subarray(middle, to))
    from = to
  }
  const sorted = array.slice()
  let at = 0
  for (const part of [...casting, ...others]) {
    sorted.set(part, at)
    at += part.length
  }
  whole.index!.array = sorted
  whole.userData = { casting: casting.reduce((sum, { length }) => sum + length, 0) }
  return whole
}

/**
 * A model made from simple shapes, the way one works with clay: every piece gets a material, a color
 * and a place. In the end all pieces of one material become a single mesh, however many there were,
 * so a whole street costs the graphics card no more than a few boxes.
 */
export class Kit {
  private readonly pieces = new Map<Material, BufferGeometry[]>()
  private frame = new Matrix4()
  private isCasting = true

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
  put(material: Material, shape: BufferGeometry, at: Vec, { color = '#ffffff', turn = [0, 0, 0] }: Look = {}): void {
    const turned = new Quaternion().setFromEuler(new Euler(...turn))
    shape.applyMatrix4(new Matrix4().compose(new Vector3(...at), turned, new Vector3(1, 1, 1)).premultiply(this.frame))
    const { count } = shape.attributes.position
    const { r, g, b } = new Color(color)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i)
    shape.setAttribute('color', new BufferAttribute(colors, 3))
    // Some of three's shapes come without an index, and shapes can only be merged when all are alike.
    if (!shape.index) shape.setIndex(Array.from({ length: count }, (_, i) => i))
    if (!this.isCasting) shape.userData.casting = 0
    this.of(material).push(shape)
  }

  private of(material: Material): BufferGeometry[] {
    const shapes = this.pieces.get(material) ?? []
    this.pieces.set(material, shapes)
    return shapes
  }

  // `at` is the middle of the underside for blocks and columns, so that things can be stacked.

  box(material: Material, [w, h, d]: Vec, [x, y, z]: Vec, look?: Look & { soft?: number }): void {
    // Rounded edges cost nine times the triangles, so only pieces large enough to show them get any.
    const soft = Math.min(w, h, d) < 0.025 ? 0 : (look?.soft ?? Math.min(w, h, d) * 0.12)
    const shape = soft > 0 ? new RoundedBoxGeometry(w, h, d, soft > 0.05 ? 3 : 1, soft) : new BoxGeometry(w, h, d)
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

  column(
    material: Material,
    [top, bottom, h]: readonly [topRadius: number, bottomRadius: number, height: number],
    [x, y, z]: Vec,
    look?: Look & { sides?: number },
  ): void {
    this.put(material, new CylinderGeometry(top, bottom, h, look?.sides ?? 16), [x, y + h / 2, z], look)
  }

  /** `radius` can differ per axis, for eggs and pebbles. */
  ball(material: Material, radius: number | Vec, at: Vec, look?: Look & { detail?: number }): void {
    const [x, y, z] = typeof radius === 'number' ? [radius, radius, radius] : radius
    const largest = Math.max(x, y, z)
    const detail = look?.detail ?? (largest < 0.025 ? 7 : largest < 0.06 ? 10 : 14)
    const shape = new SphereGeometry(1, detail, Math.round(detail * 0.7))
    this.put(material, shape.scale(x, y, z), at, look)
  }

  ring(material: Material, radius: number, thickness: number, at: Vec, look?: Look & { sides?: number }): void {
    this.put(material, new TorusGeometry(radius, thickness, 8, look?.sides ?? 24), at, look)
  }

  /** Turned on a lathe from its outline, bottom to top. */
  turned(
    material: Material,
    outline: readonly (readonly [radius: number, y: number])[],
    at: Vec,
    look?: Look & { sides?: number },
  ): void {
    const points = outline.map(([radius, y]) => new Vector2(radius, y))
    this.put(material, new LatheGeometry(points, look?.sides ?? 28), at, look)
  }

  /** A bent rod through all of `points`. */
  rod(material: Material, points: readonly Vec[], radius: number, look?: Look & { sides?: number; closed?: boolean }): void {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), look?.closed)
    const steps = points.length === 2 ? 1 : points.length * 4
    this.put(material, new TubeGeometry(curve, steps, radius, look?.sides ?? 7, look?.closed), [0, 0, 0], look)
    if (look?.closed) return
    for (const end of [points[0], points.at(-1)!]) this.ball(material, radius, end, { ...look, detail: 7 })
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

  /** One mesh per material. The kit is empty afterwards. */
  build(): Group {
    const model = new Group()
    for (const [material, shapes] of this.pieces) {
      const mesh = new Piece(joined(shapes), material)
      Object.assign(mesh, { castShadow: castingOf(mesh.geometry) > 0, receiveShadow: true })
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
  const [columns, lines] = [12, 6]
  const slope = (side: number, drop: number, isUnderside: boolean) => {
    const [positions, uvs, index]: [number[], number[], number[]] = [[], [], []]
    const length = side % 2 === 0 ? width : depth
    const height = Math.hypot(rise, side % 2 === 0 ? depth / 2 : (width * (1 - ridge)) / 2)
    for (let line = 0; line <= lines; line++) {
      for (let column = 0; column <= columns; column++) {
        const [along, down] = [(column / columns) * 2 - 1, line / lines]
        const [x, y, z] = point(side, along, down)
        positions.push(x, y - drop, z)
        uvs.push((along * length * rows) / 16, ((1 - down) * height * rows) / 8)
        if (line === lines || column === columns) continue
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
    kit.put(paint, slope(side, 0, false), at, look)
    kit.put(paints.clay, slope(side, thickness, true), at, { color: wood })
  }
  kit.withoutShadow(() => addRidges(kit, paints, point, [width, rise], at, { thickness, ridge, eavesColor }))
}

/** Plaster along the edges of such a roof, whose shape is `point`. */
function addRidges(
  kit: Kit,
  paints: Paints,
  point: (side: number, along: number, down: number) => Vec,
  [width, rise]: readonly [number, number],
  at: Vec,
  { thickness, ridge, eavesColor }: { thickness: number; ridge: number; eavesColor: string },
): void {
  const shift = ([x, y, z]: Vec): Vec => [x + at[0], y + at[1], z + at[2]]
  const eaves = [0, 1, 2, 3].flatMap((side) => {
    const line = Array.from({ length: 9 }, (_, i) => point(side, (i / 4 - 1) * (side === 0 || side === 3 ? 1 : -1), 1))
    return line.slice(0, -1).map(([x, y, z]) => shift([x, y - thickness / 2, z]))
  })
  kit.rod(paints.clay, eaves, thickness * 0.62, { color: eavesColor, closed: true, sides: 5 })
  for (const side of [0, 2]) {
    for (const along of [-1, 1]) {
      // Past the eaves, where the same curve keeps rising: the horn at each corner.
      const hip = [0, 0.3, 0.6, 0.85, 1, 1.12].map((down) => shift(point(side, along, down)))
      kit.rod(paints.clay, hip, thickness * 0.55, { color: RIDGE_PLASTER, sides: 6 })
    }
  }
  const end = (ridge * width) / 2
  kit.rod(paints.clay, [shift([-end, rise * 1.07, 0]), shift([0, rise, 0]), shift([end, rise * 1.07, 0])], thickness * 0.8, {
    color: RIDGE_PLASTER,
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
  kit.rod(paints.clay, [[at[0] - end, at[1] + rise, at[2]], [at[0] + end, at[1] + rise, at[2]]], thickness * 0.8, {
    color: ridge,
    sides: 6,
  })
}
