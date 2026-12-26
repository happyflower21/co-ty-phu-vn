import {
  BatchedMesh,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TRAY_RADIUS } from './boardBuilder'
import { BACK, FRONT, gableRoof, Kit, LEFT, RIGHT, sweptRoof, TOP, WALLS, type Vec } from './kit'
import { addLandmark81 } from './modelsBuilder'
import type { Paints } from './paints'
import { canvas, picture, randomFrom, signboard, water } from './textures'

/** The river; the board's tray stands in it like an island. */
const WATER_Y = -0.92
const BANK_Y = -0.5
/** Where the quays begin. */
const QUAY = TRAY_RADIUS + 1.15

/** How exact a shape has to be over there: far less than on the board. See `Kit`. */
const FAR = 0.012

/** Something that is never quite still. */
export interface Scenery {
  root: Object3D
  /** Puts everything where it is after so many `seconds`. */
  drift: (seconds: number) => void
}

/** A point around the board: 0° is to the right in the default view, 90° at the back, 180° to the left. */
const around = (degrees: number, radius: number): { x: number; z: number; inwards: number } => {
  const angle = (degrees * Math.PI) / 180
  const [x, z] = [Math.cos(angle) * radius, -Math.sin(angle) * radius]
  return { x, z, inwards: Math.atan2(-x, -z) }
}

/** Adds a model on the ground of a bank, looking at the board. */
function onBank(kit: Kit, degrees: number, radius: number, size: number, work: () => void): void {
  const { x, z, inwards } = around(degrees, radius)
  kit.within([x, BANK_Y, z], inwards, size, work)
}

/** Hà Nội on the left bank and Sài Gòn on the right one of a river that has to be there already. */
export function buildScenery(paints: Paints): Scenery {
  const root = new Group()
  const kit = new Kit(FAR)
  addOldQuarter(kit, paints)
  addTheHucBridge(kit, paints)
  addSaiGon(kit, paints)
  kit.withoutShadow(() => {
    addBank(kit, paints, 97, 199, '#a9bd7e')
    addBank(kit, paints, -21, 83, '#b9c391')
  })
  for (const [degrees, radius, size] of FAR_TREES) onBank(kit, degrees, radius, size, () => kit.ball(paints.clay, [0.4, 0.18, 0.4], [0, 0.75, 0], { detail: 6, isShade: true }))
  root.add(kit.build(0), signs())

  const boats = buildBoats(paints)
  const clouds = buildClouds(paints)
  // The paint of the boats is that of the houses, and would have to be mixed anew for every change between the two.
  // Hills, trees and lotus go along with them, because hardly any of those are ever in the picture.
  const [harbor, sky] = [afloat([...boats, ...buildHills(paints), ...buildFarTrees(paints), ...buildLotus(paints)], paints.clay.clone()), afloat(clouds, paints.cotton)]
  harbor.receiveShadow = true
  root.add(harbor, sky)

  const [place, at, turn, still, size] = [new Matrix4(), new Vector3(), new Quaternion(), new Quaternion(), new Vector3(1, 1, 1)]
  return {
    root,
    drift(seconds) {
      for (const [i, { x, z, yaw }] of boats.entries()) {
        const t = seconds * 0.8 + i * 2.1
        at.set(x + Math.sin(t * 0.21) * 0.35, WATER_Y + Math.sin(t) * 0.028, z + Math.cos(t * 0.17) * 0.25)
        turn.setFromEuler(new Euler(Math.sin(t * 0.9) * 0.022, yaw + Math.sin(t * 0.23) * 0.09, Math.sin(t * 1.1) * 0.035))
        harbor.setMatrixAt(i, place.compose(at, turn, size.setScalar(1)))
      }
      for (const [i, { x, y, z, speed, scale }] of clouds.entries()) {
        const along = ((((x + seconds * speed + CLOUD_REACH) % (2 * CLOUD_REACH)) + 2 * CLOUD_REACH) % (2 * CLOUD_REACH)) - CLOUD_REACH
        sky.setMatrixAt(i, place.compose(at.set(along, y, z), still, size.setScalar(scale)))
      }
    },
  }
}

/** Models that move or are seen on their own, but are drawn in one go. None of them throws a shadow. */
function afloat(models: readonly { shape: BufferGeometry }[], paint: Material): BatchedMesh {
  const count = (of: (shape: BufferGeometry) => number) => models.reduce((sum, { shape }) => sum + of(shape), 0)
  const all = new BatchedMesh(models.length, count((shape) => shape.attributes.position.count), count((shape) => shape.index!.count), paint)
  for (const { shape } of models) {
    all.addInstance(all.addGeometry(shape))
    shape.dispose()
  }
  // Each of them is left out on its own while it cannot be seen.
  all.frustumCulled = false
  return all
}

// ---------- Water ----------

export function buildRiver(): Scenery {
  const look = water()
  const radius = 90
  for (const texture of [look.map, look.bumpMap]) texture.repeat.setScalar(radius / 5)
  const material = new MeshStandardMaterial({ ...look, color: '#d7ece2', bumpScale: 2.2 })
  const root = new Mesh(new CircleGeometry(radius, 48).rotateX(-Math.PI / 2), material)
  root.position.y = WATER_Y
  root.receiveShadow = true
  return {
    root,
    drift(seconds) {
      look.map.offset.set(seconds * 0.004, seconds * 0.0025)
      look.bumpMap.offset.set(seconds * -0.006, seconds * 0.007)
    },
  }
}

// ---------- Banks ----------

/** A slice of land from the quay outwards, between two angles. */
function addBank(kit: Kit, paints: Paints, from: number, to: number, grass: string): void {
  const slice = (inner: number, outer: number, wobble: number) => {
    const shape = new Shape()
    const steps = 24
    for (let i = 0; i <= steps; i++) {
      const degrees = from + ((to - from) * i) / steps
      const { x, z } = around(degrees, inner + Math.sin(degrees * 0.13) * wobble)
      if (i === 0) shape.moveTo(x, -z)
      else shape.lineTo(x, -z)
    }
    for (const degrees of [to + 4, (from + to) / 2, from - 4]) {
      const { x, z } = around(degrees, outer)
      shape.lineTo(x, -z)
    }
    return shape
  }
  const height = BANK_Y - WATER_Y
  kit.sheet(paints.clay, slice(QUAY, 48, 0.22), height + 0.3, [0, WATER_Y - 0.3, 0], { color: '#c9b995', bevel: 0.05 })
  kit.sheet(paints.clay, slice(QUAY + 0.16, 47, 0.22), 0.03, [0, BANK_Y, 0], { color: '#ded0ad' })
  kit.sheet(paints.clay, slice(QUAY + 2.5, 46, 0.3), 0.035, [0, BANK_Y + 0.012, 0], { color: grass })
  // Bollards along the edge of the quay.
  for (let degrees = from + 3; degrees < to - 2; degrees += 4.8) {
    const { x, z } = around(degrees, QUAY + 0.24 + Math.sin(degrees * 0.13) * 0.22)
    kit.column(paints.clay, [0.05, 0.062, 0.17], [x, BANK_Y, z], { color: '#f3ead2', sides: 5, isOpen: true })
    kit.column(paints.clay, [0, 0.068, 0.06], [x, BANK_Y + 0.165, z], { color: '#b5452e', sides: 7 })
  }
}

/** Low hills on the horizon, with bushes strewn over the fields in front of them. */
function buildHills(paints: Paints): { shape: BufferGeometry }[] {
  const random = randomFrom(503)
  const hills = Array.from({ length: 22 }, (_, i) => {
    const kit = new Kit(FAR)
    const { x, z, inwards } = around(-24 + i * 11, 47 + random() * 9)
    const width = 8 + random() * 7
    // Only the half towards the board, for nobody ever gets behind them.
    const hill = new SphereGeometry(1, 8, 3, 0, Math.PI, 0, Math.PI / 2).scale(width, 2 + random() * 3.4, width * 0.7)
    kit.put(paints.clay, hill, [x, BANK_Y - 0.6, z], { color: ['#a3bf8a', '#93b28a', '#b1c795'][i % 3], turn: [0, inwards, 0] })
    return kit
  })
  const bushes = Array.from({ length: 70 }, (_, i) => {
    const kit = new Kit(FAR)
    const degrees = i % 2 ? 99 + random() * 98 : -19 + random() * 100
    const size = 0.22 + random() * 0.4
    const { x, z } = around(degrees, QUAY + 8 + random() * 22)
    kit.ball(paints.clay, [size, size * 0.8, size], [x, BANK_Y + size * 0.4, z], { color: ['#7fa35a', '#6f9a4d', '#92b26a'][i % 3], detail: 6 })
    return kit
  })
  return [...hills, ...bushes].map((kit) => ({ shape: onlyShape(kit) }))
}

// ---------- Trees ----------

const crown = (kit: Kit, paints: Paints, at: Vec, radius: number, colors: readonly string[], seed: number) => {
  const random = randomFrom(seed)
  const clumps = Math.round(21 * radius ** 0.7)
  const addClump = (i: number) => {
    const [angle, reach] = [i * 2.4 + random() * 0.5, Math.sqrt((i + 0.5) / clumps) * radius]
    const size = radius * (0.26 + random() * 0.12)
    const dome = Math.sqrt(1 - (reach / radius) ** 2 * 0.92) * radius * 0.62
    // Three rows are enough, for the clumps hide most of each other.
    kit.put(
      paints.clay,
      new SphereGeometry(1, 8, 3).scale(size, size * 0.7, size),
      [at[0] + Math.cos(angle) * reach, at[1] + dome - size * 0.4, at[2] + Math.sin(angle) * reach],
      { color: colors[i % colors.length], turn: [random(), random() * 3, 0] },
    )
  }
  kit.withoutShadow(() => {
    for (let i = 0; i < clumps; i++) addClump(i)
  })
  // Shade under the leaves, and on the ground.
  kit.ball(paints.clay, [radius * 0.8, radius * 0.34, radius * 0.8], [at[0], at[1] + radius * 0.06, at[2]], { color: colors.at(-1), detail: 8 })
}

/** Phượng vĩ in full bloom: a flat crown of red over a forked trunk. */
function addFlameTree(kit: Kit, paints: Paints, seed: number): void {
  const bark = '#7a5b41'
  kit.rod(paints.clay, [[0, 0, 0], [0.04, 0.45, 0], [0, 0.85, 0.02]], 0.062, { color: bark, sides: 5 })
  for (const [x, z] of [[0.42, 0.1], [-0.38, 0.16], [0.02, -0.4]]) kit.rod(paints.clay, [[0.01, 0.75, 0], [x * 0.6, 1.0, z * 0.6], [x, 1.16, z]], 0.034, { color: bark, sides: 4 })
  crown(kit, paints, [0, 1.12, 0], 0.72, ['#d9432c', '#e25a38', '#c8361f', '#e36c40', '#7f9a4a'], seed)
}

function addGreenTree(kit: Kit, paints: Paints, seed: number, size: number): void {
  kit.rod(paints.clay, [[0, 0, 0], [0.02, 0.6 * size, 0]], 0.05 * size, { color: '#7a5b41' })
  crown(kit, paints, [0, 0.72 * size, 0], 0.46 * size, ['#6f9a4d', '#5d8b45', '#83ab5a', '#527d3d'], seed)
}

/** Where the two cities end: angle, distance, size, seed. */
const FAR_TREES = [
  [104, 13.4, 1.25, 31], [108.5, 14.6, 1.25, 37], [189, 14, 1.25, 41], [194, 12.6, 1.25, 43], [102, 16, 1.25, 47], [192, 16.5, 1.25, 53],
  [-17, 13.4, 1.2, 103], [-13, 15, 1.2, 107], [81, 14.5, 1.2, 109], [79, 17, 1.2, 113],
] as const

const buildFarTrees = (paints: Paints): { shape: BufferGeometry }[] =>
  FAR_TREES.map(([degrees, radius, size, seed]) => {
    const kit = new Kit(FAR)
    onBank(kit, degrees, radius, size, () => addGreenTree(kit, paints, seed, 1))
    return { shape: onlyShape(kit) }
  })

function addPalm(kit: Kit, paints: Paints, seed: number): void {
  const random = randomFrom(seed)
  const lean = (random() - 0.5) * 0.4
  kit.withoutShadow(() => kit.rod(paints.clay, [[0, 0, 0], [lean * 0.3, 0.7, 0.03], [lean, 1.35, 0]], 0.042, { color: '#9a7a55' }))
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + random()
    const [dx, dz] = [Math.cos(angle), Math.sin(angle)]
    const color = i % 2 ? '#5f9147' : '#4f8140'
    kit.withoutShadow(() => {
      for (let k = 1; k <= 3; k++) {
        const at: Vec = [lean + dx * k * 0.145, 1.38 + 0.062 * k - 0.041 * k * k, dz * k * 0.145]
        kit.ball(paints.clay, [0.155, 0.014, 0.064 - k * 0.01], at, { color, turn: [0, -angle, -0.15 * k + 0.2], detail: 4, isMound: true })
      }
    })
    // Inside of the leaf, it throws the shadow for all of it.
    kit.ball(paints.clay, [0.27, 0.004, 0.05], [lean + dx * 0.29, 1.37, dz * 0.29], { color, turn: [0, -angle, 0], detail: 4 })
  }
}

// ---------- Hà Nội ----------

const OCHRES = ['#f7c862', '#f1ba54', '#fbd98c', '#f5c05c', '#f9d075', '#efc26e']
const SHUTTERS = ['#2f7a68', '#36806f', '#2c6f74']
const AWNINGS = [['#c0392b', '#fbf1d8'], ['#2f7d5b', '#fbf1d8'], ['#2d6a9a', '#fbf1d8'], ['#d98a2b', '#fbf1d8']]

/** A tube house: as wide as one room, as deep as the block, with a shop at street level. */
function addTubeHouse(kit: Kit, paints: Paints, seed: number, width: number, floors: number): void {
  const random = randomFrom(seed * 7919 + 13)
  const { clay, wall, metal } = paints
  const [storey, depth] = [0.74, 1.5]
  const height = floors * storey
  const color = OCHRES[seed % OCHRES.length]
  const shutter = SHUTTERS[seed % SHUTTERS.length]
  const front = depth / 2
  const [cream, wood] = ['#fbf1d8', '#6b3d1f']

  kit.box(wall, [width, height, depth], [0, 0, 0], { color, soft: 0.02 })
  gableRoof(kit, paints, [width + 0.1, 0.44, depth + 0.26], [0, height - 0.02, 0], { rows: 11 })
  kit.withoutShadow(() => {
    kit.box(clay, [width + 0.04, 0.09, depth + 0.05], [0, 0, 0], { color: '#bfae8a', only: WALLS })
    for (let floor = 1; floor <= floors; floor++) {
      kit.box(clay, [width + 0.05, 0.05, depth + 0.07], [0, floor * storey - 0.05, 0], { color: cream, only: WALLS })
    }

    // Whatever lies flat against the front is no more than that: a front.
    const only = [FRONT]
    // Shop: open doors, darkness behind them, an awning above.
    const door = width * 0.62
    kit.box(clay, [door + 0.09, 0.5, 0.03], [0, 0.03, front], { color: cream, only })
    kit.box(clay, [door, 0.45, 0.04], [0, 0.04, front], { color: '#3a2415', only })
    for (const side of [-1, 1]) {
      for (const k of [0, 1]) {
        kit.box(clay, [door * 0.17, 0.44, 0.022], [side * (door / 2 - door * 0.085 - k * door * 0.17), 0.045, front + 0.024 + k * 0.004], { color: wood, only })
      }
    }
    const stripes = 7
    const [dark, light] = AWNINGS[Math.floor(random() * AWNINGS.length)]
    for (let i = 0; i < stripes; i++) {
      const w = (width * 0.94) / stripes
      kit.box(clay, [w, 0.022, 0.4], [(i - (stripes - 1) / 2) * w, 0.52, front + 0.19], { color: i % 2 ? light : dark, only: [TOP], turn: [0.42, 0, 0] })
      kit.box(clay, [w, 0.06, 0.012], [(i - (stripes - 1) / 2) * w, 0.405, front + 0.372], { color: i % 2 ? light : dark, only })
    }

    // Upper floors: French windows with green shutters, some with a balcony.
    for (let floor = 1; floor < floors; floor++) {
      const y = floor * storey
      const count = width > 0.95 ? 2 : 1
      const hasBalcony = floor === 1 || random() > 0.5
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) / 2) * width * 0.46
        const [w, h, sill] = [0.2, hasBalcony ? 0.46 : 0.36, hasBalcony ? 0.05 : 0.16]
        kit.box(clay, [w + 0.07, h + 0.06, 0.03], [x, y + sill - 0.02, front], { color: cream, only })
        kit.box(clay, [w, h, 0.034], [x, y + sill, front], { color: '#40332a', only })
        const isOpen = random() > 0.4
        for (const side of [-1, 1]) {
          const leaf = isOpen ? side * (w / 2 + 0.055) : side * w * 0.26
          kit.box(clay, [isOpen ? 0.1 : w * 0.49, h, 0.018], [x + leaf, y + sill, front + 0.022], { color: shutter, only })
          for (const s of [0.33, 0.67]) kit.box(clay, [isOpen ? 0.078 : w * 0.38, 0.014, 0.024], [x + leaf, y + sill + h * s, front + 0.024], { color: '#25584f', only })
        }
      }
      if (!hasBalcony) continue
      const reach = 0.17
      kit.box(clay, [width * 0.9, 0.035, reach], [0, y + 0.01, front + reach / 2], { color: cream, only: [RIGHT, LEFT, TOP, FRONT] })
      kit.box(clay, [width * 0.9, 0.016, 0.02], [0, y + 0.24, front + reach - 0.012], { color: '#3c332c', only: [TOP, FRONT] })
      for (let i = 0; i <= 8; i++) kit.box(metal, [0.012, 0.2, 0.011], [(i / 8 - 0.5) * width * 0.88, y + 0.045, front + reach - 0.012], { color: '#4b423a', only })
      for (const side of [-1, 1]) kit.box(clay, [0.016, 0.016, reach], [side * width * 0.445, y + 0.24, front + reach / 2], { color: '#3c332c', only: [TOP] })
      // Flower pots on the railing.
      for (let i = 0; i < 3; i++) {
        if (random() > 0.6) continue
        const x = (i - 1) * width * 0.27
        kit.ball(clay, [0.065, 0.05, 0.05], [x, y + 0.11, front + reach - 0.055], { color: '#5f9147', detail: 4, isMound: true })
        kit.ball(clay, 0.024, [x + 0.02, y + 0.15, front + reach - 0.03], { color: i % 2 ? '#e0567a' : '#d9432c', isMound: true })
      }
    }
    const gable = new Shape()
    gable.moveTo(-depth / 2, 0).lineTo(depth / 2, 0).lineTo(0, 0.4)
    kit.sheet(wall, gable, width - 0.03, [-(width - 0.03) / 2, height - 0.02, 0], { color, upright: true, turn: [0, Math.PI / 2, 0] })
  })
}

/** Where the houses of the old quarter stand: angle, width, storeys. Lower towards the middle of the picture. */
const TUBE_HOUSES = [
  [114.5, 1.0, 2], [119.6, 1.1, 2], [124.6, 0.9, 3], [129.4, 1.12, 2], [134.5, 1.0, 3], [139.6, 1.15, 3],
  [144.7, 0.92, 4], [149.5, 1.08, 3], [154.6, 1.05, 4], [159.5, 0.95, 3], [164.5, 1.12, 4], [169.6, 1.0, 3], [174.6, 1.1, 3],
  [179.8, 1.0, 2],
] as const
const HOUSE_ROW = QUAY + 2.05

function addOldQuarter(kit: Kit, paints: Paints): void {
  for (const [i, [degrees, width, floors]] of TUBE_HOUSES.entries()) {
    onBank(kit, degrees, HOUSE_ROW, 1, () => addTubeHouse(kit, paints, i, width, floors))
  }
  // Roofs of the next street, seen between and above the first row.
  const random = randomFrom(211)
  kit.withoutShadow(() => {
    for (let i = 0; i < 12; i++) {
      const height = 1.5 + random() * 1.5
      onBank(kit, 117 + i * 5.3, HOUSE_ROW + 2.5 + random() * 0.4, 1, () => {
        kit.box(paints.wall, [1.2, height, 1.4], [0, 0, 0], { color: OCHRES[i % 6], soft: 0.02 })
        gableRoof(kit, paints, [1.34, 0.46, 1.7], [0, height, 0], { rows: 9 })
      })
    }
  })
  for (const [degrees, seed] of [[121.8, 5], [141.9, 11], [161.9, 17], [185.5, 23]]) {
    onBank(kit, degrees, QUAY + 0.72, 1, () => addFlameTree(kit, paints, seed))
  }
}

/** Cầu Thê Húc: "where the morning light rests", an arch of red wood that leads to a small island. */
function addTheHucBridge(kit: Kit, paints: Paints): void {
  const { clay, glaze } = paints
  const [red, deep] = ['#cf3d27', '#9c2a1a']
  const [start, end] = [around(193, QUAY + 0.25), around(217, TRAY_RADIUS + 1.55)]
  const [dx, dz] = [end.x - start.x, end.z - start.z]
  const length = Math.hypot(dx, dz)
  const [half, rise, spans] = [0.3, 0.5, 13]
  const deck = (t: number) => Math.sin(t * Math.PI) * rise
  // Along the bridge, from the bank to the island: x runs from 0 to `length`.
  kit.within([start.x, BANK_Y + 0.02, start.z], Math.atan2(-dz, dx), 1, () => {
    const planks = 34
    for (let i = 0; i < planks; i++) {
      const t = (i + 0.5) / planks
      const slope = Math.atan((Math.cos(t * Math.PI) * Math.PI * rise) / length)
      kit.box(clay, [(length / planks) * 0.94, 0.035, half * 2 + 0.08], [t * length, deck(t), 0], { color: i % 3 ? '#b9502f' : '#a94527', only: [TOP, ...WALLS], turn: [0, 0, slope] })
    }
    for (const side of [-1, 1]) {
      const along = (lift: number): Vec[] => Array.from({ length: 9 }, (_, i): Vec => [(i / 8) * length, deck(i / 8) + lift, side * half])
      kit.rod(glaze, along(0.31), 0.021, { color: red })
      kit.withoutShadow(() => {
        kit.rod(glaze, along(0.2), 0.013, { color: red })
        kit.rod(glaze, along(-0.015), 0.032, { color: deep })
      })
      for (let i = 0; i <= spans; i++) {
        const t = i / spans
        const [x, y] = [t * length, deck(t)]
        const foot = WATER_Y - BANK_Y - 0.1
        kit.box(glaze, [0.04, 0.36, 0.04], [x, y, side * half], { color: red, only: WALLS })
        kit.ball(glaze, [0.032, 0.03, 0.032], [x, y + 0.375, side * half], { color: '#e8b64a', detail: 4, isMound: true })
        if (i > 0 && i < spans) kit.box(clay, [0.038, y - foot, 0.038], [x, foot, side * half * 0.86], { color: deep, only: WALLS })
      }
    }
  })
  kit.within([end.x, WATER_Y, end.z], 0, 1, () => {
    kit.ball(clay, [0.95, 0.5, 0.8], [0, -0.04, 0], { color: '#bba983', detail: 16, isMound: true })
    kit.ball(clay, [0.8, 0.5, 0.66], [0, 0.03, 0], { color: '#9fb673', detail: 16, isMound: true })
    for (const [x, z, r] of [[-0.72, 0.4, 0.14], [0.6, 0.5, 0.11], [0.8, 0.1, 0.13], [-0.35, 0.68, 0.1]]) kit.ball(clay, [r, r * 0.7, r], [x, 0.05, z], { color: '#a59a86', detail: 7, isMound: true })
    // A small shrine under an old tree.
    kit.within([0.1, 0.47, 0.12], 0.5, 1, () => {
      kit.box(clay, [0.5, 0.06, 0.42], [0, 0, 0], { color: '#d6c7a6' })
      kit.box(paints.wall, [0.36, 0.3, 0.28], [0, 0.06, 0], { color: '#efbd5a' })
      kit.box(clay, [0.13, 0.22, 0.02], [0, 0.06, 0.14], { color: '#7a2a18', only: [FRONT] })
      sweptRoof(kit, paints, [0.6, 0.2, 0.52], [0, 0.36, 0], { rows: 13, lift: 0.1 })
    })
    kit.within([-0.3, 0.4, -0.22], 0, 1, () => addGreenTree(kit, paints, 61, 1.15))
  })
}

// ---------- Sài Gòn ----------

function addSaiGon(kit: Kit, paints: Paints): void {
  onBank(kit, 58, QUAY + 2.7, 1, () => addMarket(kit, paints))
  onBank(kit, 18, QUAY + 2.6, 1, () => addLandmark81(kit, paints, 6.1, 1.7))
  onBank(kit, 35, QUAY + 2.7, 1, () => addBitexco(kit, paints))

  // The rest of the skyline stays low and pale, so that the two towers stand out.
  const blocks = [[-9, 1.9, 1.2, '#efe0c0'], [-2, 3.0, 1.15, '#dfe5dc'], [4, 2.2, 1.0, '#f1cf9d'], [9.6, 2.7, 1.05, '#ecd9b2'], [26.5, 2.4, 1.0, '#e8dcc6'], [43.5, 1.9, 0.95, '#dbe4e2'], [74.5, 1.5, 1.1, '#f0d7a4'], [79, 1.15, 1.0, '#e4ddcd']] as const
  for (const [i, [degrees, height, width, color]] of blocks.entries()) {
    onBank(kit, degrees, QUAY + 2.5 + (i % 2) * 0.5, 1, () => addBlock(kit, paints, width, height, color, i))
  }
  kit.withoutShadow(() => {
    for (const [i, [degrees, height, color]] of ([[8, 3.6, '#d9e0da'], [20, 4.3, '#eadfca'], [27, 3.3, '#d3dedf'], [37, 3.2, '#ecd9b2'], [45, 2.6, '#dfe5dc'], [65, 2.4, '#e8dcc6'], [-4.5, 3.3, '#ead8b4']] as const).entries()) {
      onBank(kit, degrees, QUAY + 5.6, 1, () => addBlock(kit, paints, 1.5, height, color, i + 3))
    }
  })
  for (const [degrees, seed] of [[-15, 71], [-5, 73], [9, 79], [25.5, 83], [38.5, 89], [69.5, 97], [76, 101]]) {
    onBank(kit, degrees, QUAY + 0.78, 1, () => addPalm(kit, paints, seed))
  }
}

/** Office or flats: a plain block with a grid of windows. */
function addBlock(kit: Kit, paints: Paints, width: number, height: number, color: string, seed: number): void {
  const { clay, glaze } = paints
  const depth = width * 0.86
  kit.box(clay, [width, height, depth], [0, 0, 0], { color, soft: 0.03 })
  kit.withoutShadow(() => {
    kit.box(clay, [width + 0.05, 0.07, depth + 0.05], [0, height - 0.03, 0], { color: '#fbf4e2', soft: 0.02 })
    kit.box(clay, [width * 0.4, 0.2, depth * 0.4], [width * (seed % 2 ? 0.16 : -0.16), height, 0], { color: '#cfc3a8', soft: 0.02 })
    const rows = Math.floor((height - 0.25) / 0.3)
    // Bands rather than single panes: from this far, they look the same and cost a tenth.
    for (let row = 0; row < rows; row++) {
      const pane = seed % 3 ? '#7fa3b0' : '#6d93a8'
      kit.box(glaze, [width * 0.86, 0.15, depth + 0.012], [0, 0.22 + row * 0.3, 0], { color: pane, only: [FRONT, BACK] })
      kit.box(glaze, [width + 0.012, 0.15, depth * 0.84], [0, 0.22 + row * 0.3, 0], { color: pane, only: [RIGHT, LEFT] })
    }
    for (let i = 1; i < 5; i++) kit.box(clay, [0.035, height - 0.1, depth + 0.03], [(i / 5 - 0.5) * width * 0.9, 0.05, 0], { color, only: [FRONT, BACK] })
  })
}

/** A market hall with the clock tower that everybody knows from Chợ Bến Thành. */
function addMarket(kit: Kit, paints: Paints): void {
  const { clay, wall, glaze } = paints
  const [cream, stucco, trim] = ['#fbf1d8', '#f4dba6', '#a43a26']
  const front = 0.95
  // Three aisles behind the facade.
  kit.box(wall, [4.5, 0.8, 1.7], [0, 0, 0], { color: stucco, soft: 0.02 })
  gableRoof(kit, paints, [4.7, 0.5, 2.05], [0, 0.78, 0], { rows: 7 })
  kit.box(clay, [4.6, 0.08, 1.9], [0, 0, 0], { color: '#bfae8a' })
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = side * (0.75 + i * 0.44)
      kit.box(clay, [0.32, 0.46, 0.04], [x, 0.04, 0.85], { color: '#4a3322', only: [FRONT] })
      kit.box(clay, [0.07, 0.72, 0.09], [x + side * 0.22, 0, 0.86], { color: cream, only: [RIGHT, LEFT, TOP, FRONT] })
      for (let s = 0; s < 4; s++) {
        kit.box(clay, [0.095, 0.018, 0.26], [x + (s - 1.5) * 0.095, 0.52, 0.97], { color: s % 2 ? cream : i % 2 ? '#2f7d5b' : '#c0392b', only: [TOP, FRONT], turn: [0.45, 0, 0] })
      }
    }
  }
  // Tower: gate with three doors, clock, bell storey, roof.
  kit.box(wall, [1.16, 1.25, 1.1], [0, 0, front - 0.45], { color: '#f6e0af', soft: 0.02 })
  for (const x of [-0.56, -0.2, 0.2, 0.56]) kit.box(clay, [0.075, 1.2, 0.08], [x, 0, front + 0.11], { color: cream, only: [RIGHT, LEFT, FRONT] })
  for (const x of [-0.38, 0, 0.38]) {
    kit.box(clay, [0.23, 0.5, 0.03], [x, 0.03, front + 0.1], { color: '#4a3322', only: [FRONT] })
    kit.put(clay, new CircleGeometry(0.115, 8, 0, Math.PI), [x, 0.53, front + 0.115], { color: '#4a3322' })
  }
  kit.box(clay, [1.26, 0.07, 1.2], [0, 1.22, front - 0.45], { color: cream, soft: 0.015 })
  kit.box(wall, [0.86, 0.98, 0.82], [0, 1.27, front - 0.45], { color: '#f6e0af', soft: 0.02 })
  for (const side of [-1, 1]) kit.box(clay, [0.09, 0.98, 0.09], [side * 0.4, 1.27, front - 0.07], { color: cream, soft: 0.012 })
  kit.box(clay, [0.98, 0.07, 0.94], [0, 2.22, front - 0.45], { color: cream, soft: 0.015 })
  for (const turn of [0, Math.PI / 2, -Math.PI / 2]) {
    kit.within([0, 1.78, front - 0.45], turn, 1, () => {
      const z = turn === 0 ? 0.415 : 0.435
      kit.column(clay, [0.3, 0.3, 0.03], [0, 0, z], { color: trim, turn: [Math.PI / 2, 0, 0], sides: 30 })
      kit.column(clay, [0.262, 0.262, 0.04], [0, 0, z], { color: '#fffaf0', turn: [Math.PI / 2, 0, 0], sides: 30 })
      for (let hour = 0; hour < 12; hour++) {
        const angle = (hour * Math.PI) / 6
        kit.box(clay, [hour % 3 ? 0.013 : 0.022, hour % 3 ? 0.03 : 0.048, 0.01], [Math.sin(angle) * 0.215, Math.cos(angle) * 0.215 + 0.001, z + 0.024], { color: '#2f2018', only: [FRONT], turn: [0, 0, -angle] })
      }
      // Ten past ten, as on every clock that is meant to look good.
      for (const [angle, length] of [[-0.98, 0.13], [1.05, 0.19]]) {
        kit.box(clay, [0.02, length, 0.01], [Math.sin(angle) * length * 0.45, 0.012 + (Math.cos(angle) - 1) * length * 0.45, z + 0.032], { color: '#2f2018', only: [FRONT], turn: [0, 0, -angle] })
      }
      kit.column(clay, [0.022, 0.022, 0.02], [0, 0.006, z + 0.03], { color: '#2f2018', turn: [Math.PI / 2, 0, 0], sides: 10 })
    })
  }
  sweptRoof(kit, paints, [1.2, 0.5, 1.16], [0, 2.3, front - 0.45], { rows: 8, lift: 0.1, ridge: 0.18 })
  kit.ball(glaze, 0.06, [0, 2.86, front - 0.45], { color: '#e8b64a' })
}

/** Bitexco: the lotus bud, with its helipad sticking out near the top. */
function addBitexco(kit: Kit, paints: Paints): void {
  const { clay, glaze } = paints
  const height = 4.7
  const steps = 21
  /** Half the width at a share of the height. */
  const bulge = (t: number) => 0.66 * (0.78 + 0.5 * Math.sin(t * Math.PI * 0.72) - 0.92 * t ** 3.2)
  kit.box(clay, [1.9, 0.14, 1.5], [0, 0, 0], { color: '#cfc3a8', soft: 0.03 })
  kit.box(clay, [1.6, 0.36, 1.25], [0, 0.14, 0], { color: '#e9dfc6', soft: 0.04 })
  for (let i = 0; i < steps; i++) {
    const [low, high] = [i / steps, (i + 1) / steps]
    const floor = new CylinderGeometry(bulge(high), bulge(low), height / steps, 14, 1, true).scale(1, 1, 0.72)
    kit.put(glaze, floor, [0.04 * low, 0.5 + ((i + 0.5) * height) / steps, 0], { color: i % 2 ? '#6f9fb8' : '#82aec2' })
    const line = new CylinderGeometry(bulge(high) + 0.012, bulge(high) + 0.012, 0.024, 14, 1, i < steps - 1).scale(1, 1, 0.72)
    kit.withoutShadow(() => kit.put(clay, line, [0.04 * low, 0.5 + ((i + 1) * height) / steps, 0], { color: '#f0ece0' }))
  }
  const deck = 0.5 + height * 0.74
  const [x, z] = [-0.62, 0.42]
  kit.put(clay, new CylinderGeometry(0.44, 0.17, 0.16, 16), [x, deck - 0.12, z], { color: '#cfd3cb' })
  kit.column(clay, [0.48, 0.48, 0.05], [x, deck - 0.04, z], { color: '#e6e3d6', sides: 30 })
  kit.column(clay, [0.4, 0.4, 0.012], [x, deck + 0.006, z], { color: '#4d6f63', sides: 30 })
  kit.ring(clay, 0.33, 0.012, [x, deck + 0.018, z], { color: '#fbf4e2', turn: [Math.PI / 2, 0, 0], sides: 30 })
  for (const dx of [-0.1, 0.1]) kit.box(clay, [0.045, 0.01, 0.3], [x + dx, deck + 0.016, z], { color: '#fbf4e2', soft: 0 })
  kit.box(clay, [0.2, 0.01, 0.045], [x, deck + 0.016, z], { color: '#fbf4e2', soft: 0 })
  kit.column(paints.metal, [0.003, 0.03, 0.55], [0.04, 0.5 + height, 0], { color: '#dfe3df', sides: 7 })
}

/** Shop signs, printed on one sheet: letters this small cannot be modelled. */
function signs(): Mesh {
  const sign = (text: string, ground: string, [w, h]: readonly [number, number], degrees: number, radius: number, y: number, reach: number) => {
    const { x, z, inwards } = around(degrees, radius)
    const shape = new PlaneGeometry(w, h).translate(0, BANK_Y + y, reach).rotateY(inwards).translate(x, 0, z)
    return { shape, print: signboard(text, ground, w / h).image as HTMLCanvasElement }
  }
  const shops = [[4, 'PHỞ GIA TRUYỀN', '#a8321f'], [6, 'CÀ PHÊ TRỨNG', '#4a2d17'], [8, 'BÁNH MÌ', '#c26a1c'], [10, 'HÀNG BẠC', '#1f4f86'], [11, 'BÚN CHẢ', '#2f6b45']] as const
  const boards = [
    sign('CHỢ BẾN THÀNH', '#a43a26', [1.02, 0.17], 58, QUAY + 2.7, 1.1, 1.103),
    ...shops.map(([house, text, ground]) => {
      const [degrees, width] = TUBE_HOUSES[house]
      return sign(text, ground, [width * 0.84, 0.15], degrees, HOUSE_ROW, 0.645, 0.79)
    }),
  ]
  const [width, height] = [512, 96]
  for (const [i, { shape }] of boards.entries()) {
    const { uv } = shape.attributes
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / boards.length)
  }
  const map = picture(
    canvas(width, height * boards.length, (g) => {
      for (const [i, { print }] of boards.entries()) g.drawImage(print, 0, i * height, width, height)
    }),
  )
  return new Mesh(mergeGeometries(boards.map(({ shape }) => shape)), new MeshStandardMaterial({ map, roughness: 0.75 }))
}

// ---------- On the water ----------

/** Beds of lotus in the two corners nearest to the viewer. */
function buildLotus({ clay }: Paints): { shape: BufferGeometry }[] {
  const random = randomFrom(307)
  const beds = [[318, 12.3, 1.9, 20], [334, 11.9, 1.2, 9], [231, 11.9, 1.3, 12], [243, 12.6, 1.4, 10], [300, 12.8, 1.2, 8], [90, 12.4, 1.4, 9]]
  return beds.map(([degrees, radius, spread, count]) => {
    const kit = new Kit(FAR)
    const middle = around(degrees, radius)
    for (let i = 0; i < count; i++) {
      const [angle, reach] = [i * 2.4 + random(), Math.sqrt((i + 0.5) / count) * spread]
      const [x, z] = [middle.x + Math.cos(angle) * reach, middle.z + Math.sin(angle) * reach]
      if (Math.hypot(x, z) < TRAY_RADIUS + 0.35) continue
      const size = 0.2 + random() * 0.17
      kit.within([x, WATER_Y + 0.02, z], random() * 6, 1, () => {
        // A leaf is a disc with a notch.
        const leaf = new CircleGeometry(size, 13, 0.22, Math.PI * 2 - 0.44).rotateX(-Math.PI / 2)
        kit.put(clay, leaf, [0, 0.0275, 0], { color: ['#6a9c55', '#7eac5f', '#588a4c'][i % 3] })
        kit.ball(clay, [size * 0.1, 0.012, size * 0.1], [0, 0.03, 0], { color: '#c5d998', detail: 4, isMound: true })
      })
      if (i % 3 !== 0) continue
      const [fx, fz, bloom] = [x + 0.12, z + size * 0.7, 0.75 + random() * 0.45]
      kit.within([fx, WATER_Y + 0.05, fz], random() * 6, bloom, () => {
        for (const [layer, petals, lean, length, color] of [[0, 6, 1.05, 0.17, '#f2a9bd'], [1, 5, 0.62, 0.16, '#ee8fab'], [2, 3, 0.25, 0.13, '#e8799b']] as const) {
          for (let p = 0; p < petals; p++) {
            const [across, up] = [(Math.sin(lean) * length) / 2, (Math.cos(lean) * length) / 2]
            kit.within([0, 0.02, 0], (p / petals) * Math.PI * 2 + layer * 0.4, 1, () =>
              kit.ball(clay, [0.055, length * 0.54, 0.018], [0, up, 0.018 + across], { color, detail: 4, turn: [lean, 0, 0], isMound: true }),
            )
          }
        }
        kit.column(clay, [0.03, 0.02, 0.04], [0, 0.04, 0], { color: '#f0c64a', sides: 10 })
      })
    }
    return { shape: onlyShape(kit) }
  })
}

/** Everything on it is of one material, and none of it throws a shadow. */
function onlyShape(kit: Kit): BufferGeometry {
  const { geometry } = kit.build().children[0] as Mesh
  return geometry.setIndex([...geometry.index!.array.subarray(geometry.drawRange.start)])
}

interface Boat {
  shape: BufferGeometry
  x: number
  z: number
  yaw: number
}

/** Sampans, one of them on its way to the floating market. */
function buildBoats(paints: Paints): Boat[] {
  const { clay } = paints
  const berths = [[327, 14, 1.1, 'FRUIT'], [205, 14.2, 0.5, 'COVER'], [91, 14.6, 1.7, 'COVER'], [288, 14.6, 1.75, 'FLOWERS']] as const
  return berths.map(([degrees, radius, yaw, cargo]) => {
    const kit = new Kit(FAR)
    const [length, width] = [2.1, 0.56]
    const hull = (inset: number) => {
      const [l, w] = [length / 2 - inset, width / 2 - inset * 0.7]
      const shape = new Shape()
      shape.moveTo(-l, 0).bezierCurveTo(-l * 0.6, w * 1.25, l * 0.6, w * 1.25, l, 0)
      shape.bezierCurveTo(l * 0.6, -w * 1.25, -l * 0.6, -w * 1.25, -l, 0)
      return shape
    }
    kit.sheet(clay, hull(0.1), 0.16, [0, -0.08, 0], { color: '#6b4327', bevel: 0.05, curve: 5, isMound: true })
    kit.sheet(clay, hull(0), 0.1, [0, 0.06, 0], { color: '#8a5a36', bevel: 0.02, curve: 5 })
    kit.sheet(clay, hull(0.075), 0.012, [0, 0.156, 0], { color: '#5a3a24', curve: 5, isMound: true })
    for (const side of [-1, 1]) {
      const rail = [-1, -0.7, -0.3, 0.3, 0.7, 1].map((t): Vec => [(t * length) / 2, 0.165 + t ** 4 * 0.13, side * (width / 2) * 0.96 * (1 - t ** 2) ** 0.75])
      kit.rod(clay, rail, 0.021, { color: '#a87446' })
    }
    for (const x of [-0.45, 0.05, 0.5]) kit.box(clay, [0.09, 0.022, width * 0.82], [x, 0.158, 0], { color: '#a87446', soft: 0.006 })
    // The rower stands at the stern, under a nón lá.
    kit.within([-0.68, 0.16, 0], Math.PI / 2, 1, () => {
      kit.column(clay, [0.05, 0.1, 0.27], [0, 0, 0], { color: cargo === 'FLOWERS' ? '#7b4a86' : '#7a4a2c', sides: 12 })
      kit.ball(clay, [0.075, 0.085, 0.055], [0, 0.29, 0], { color: cargo === 'FLOWERS' ? '#7b4a86' : '#7a4a2c', detail: 9 })
      kit.ball(clay, 0.052, [0, 0.41, 0], { color: '#e8bd94', detail: 10 })
      kit.column(clay, [0.004, 0.17, 0.13], [0, 0.425, 0], { color: '#f0dcaa', sides: 20 })
      kit.rod(clay, [[0.07, 0.31, 0], [0.15, 0.25, 0.09], [0.17, 0.27, 0.15]], 0.02, { color: '#e8bd94' })
      kit.rod(clay, [[0.13, 0.55, 0.2], [0.24, 0.02, 0.02], [0.32, -0.3, -0.12]], 0.013, { color: '#c49a63' })
    })
    if (cargo === 'COVER') {
      const cover = new CylinderGeometry(0.29, 0.29, 0.78, 18, 1, true, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2)
      const lining = cover.clone().scale(0.98, 0.98, 0.98)
      lining.index!.array.reverse()
      lining.attributes.normal.array.forEach((value, i, all) => void (all[i] = -value))
      kit.put(clay, cover, [0.08, 0.13, 0], { color: '#c9a063' })
      kit.put(clay, lining, [0.08, 0.13, 0], { color: '#7a5a36' })
      for (const x of [-0.3, 0.08, 0.46]) {
        const arch = Array.from({ length: 13 }, (_, i): Vec => [x, 0.13 + Math.sin((i / 12) * Math.PI) * 0.294, Math.cos((i / 12) * Math.PI) * 0.294])
        kit.rod(clay, arch, 0.013, { color: '#8d6a3a' })
      }
    } else {
      const random = randomFrom(cargo.length * 101)
      const colors = cargo === 'FRUIT' ? ['#e8902e', '#f0b437', '#d3402a', '#8aae45', '#e8a23a'] : ['#e8799b', '#f4d25a', '#fbf1d8', '#d94a5e', '#b67bb0']
      for (let i = 0; i < 36; i++) {
        const [x, z] = [-0.3 + random() * 0.95, (random() - 0.5) * 0.36]
        const size = 0.046 + random() * 0.028
        kit.ball(clay, size, [x, 0.19 + random() * 0.1 * (1 - Math.abs(z) * 3), z], { color: colors[i % 5], detail: 6, isMound: true })
      }
    }
    const { x, z } = around(degrees, radius)
    return { shape: onlyShape(kit), x, z, yaw }
  })
}

// ---------- Sky ----------

const CLOUD_REACH = 34

/** Cotton wool, pulled apart and set adrift behind the board. */
function buildClouds(paints: Paints): { shape: BufferGeometry; x: number; y: number; z: number; speed: number; scale: number }[] {
  const random = randomFrom(401)
  return Array.from({ length: 9 }, (_, i) => {
    const kit = new Kit(FAR)
    const scale = 0.8 + random() * 0.7
    for (let k = 0; k < 8; k++) {
      const x = (k / 7 - 0.5) * 3.4
      const r = (1 - (Math.abs(x) / 2.3) ** 2) * (0.62 + random() * 0.3) + 0.12
      kit.ball(paints.cotton, [r * 1.15, r * 0.72, r], [x, r * 0.35, (random() - 0.5) * 0.7], { color: k % 3 ? '#ffffff' : '#fdf6ea', detail: 10, isMound: true })
    }
    const [y, z] = [1.1 + (i % 3) * 1.4 + random() * 0.6, -17.5 - (i % 4) * 3.4]
    return { shape: onlyShape(kit), x: -CLOUD_REACH + (i / 9) * 2 * CLOUD_REACH + random() * 3, y, z, speed: 0.12 + random() * 0.1, scale }
  })
}

/** Daylight from the horizon (bottom) to the zenith (top), for the inside of the sky dome. */
export function skyGradient(stops: readonly string[]): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const g = canvas.getContext('2d')!
  const sky = g.createLinearGradient(0, 256, 0, 0)
  // The camera never looks up, so most of it has to happen just above the horizon.
  for (const [i, color] of stops.entries()) sky.addColorStop((i / (stops.length - 1)) ** 3, color)
  g.fillStyle = sky
  g.fillRect(0, 0, 4, 256)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}
