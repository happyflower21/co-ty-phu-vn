import {
  BoxGeometry,
  BufferAttribute,
  CustomBlending,
  CylinderGeometry,
  DoubleSide,
  DstAlphaFactor,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Path,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  ZeroFactor,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { DiceSet, Token } from '../engine/types'
import { modelOf, type ModelName } from './assetLoader'
import { BLEED, diceFaces } from './diceTextures'
import { BACK, cutSheet, FRONT, gableRoof, Kit, LEFT, mixed, RIGHT, roundedRect, sweptRoof, TOP, WALLS, type Vec } from './kit'
import { TILE_DEPTH } from './layout'
import type { Paints } from './paints'
import { DICE_LOOKS, TOKEN_INK, type TokenInk } from './print'
import { clockFace, randomFrom, signboard, type softSpot } from './textures'

// Everything that comes, goes or moves during a game. All models stand on zero and look towards +z.

// ---------- Flags ----------

/** Points of a five-pointed star, the first one on top. */
export function star(radius: number): Shape {
  const shape = new Shape()
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 2 + (i * Math.PI) / 5
    const reach = i % 2 ? radius * 0.39 : radius
    shape[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(angle) * reach, Math.sin(angle) * reach)
  }
  return shape
}

/** Cloth that ripples away from its pole. */
function cloth(width: number, height: number, wave: number): BufferGeometry {
  const shape = new BoxGeometry(width, height, 0.012, 10, 1, 1).translate(width / 2, 0, 0)
  const { position } = shape.attributes
  for (let i = 0; i < position.count; i++) {
    const along = position.getX(i) / width
    position.setZ(i, position.getZ(i) + Math.sin(along * Math.PI * 2) * wave * along)
  }
  shape.computeVertexNormals()
  return shape
}

/** The national flag on its pole. */
export function addNationalFlag(kit: Kit, paints: Paints, [x, y, z]: Vec, height: number): void {
  const [width, drop] = [0.56, 0.373]
  kit.column(paints.metal, [0.011, 0.014, height], [x, y, z], { color: '#e9e2cf', sides: 8 })
  kit.ball(paints.metal, 0.021, [x, y + height + 0.012, z], { color: '#e8b64a', detail: 8 })
  const middle: Vec = [x + 0.01, y + height - drop / 2 - 0.02, z]
  kit.put(paints.clay, cloth(width, drop, 0.022), middle, { color: '#d3281b' })
  for (const side of [1, -1]) {
    kit.sheet(paints.clay, star(drop * 0.31), 0.012, [middle[0] + width / 2, middle[1], z + side * 0.006], {
      color: '#ffd93b',
      upright: true,
      turn: [0, side === 1 ? 0 : Math.PI, 0],
    })
  }
}

// ---------- Figures ----------

const BASE_TOP = 0.078
/** Radius of the round base that all six figures share. */
export const BASE_RADIUS = 0.25

const FIGURES: Record<Token, (kit: Kit, paints: Paints) => void> = {
  ROBOT: addRobot,
  CUB: addCub,
  PHO: addPho,
  PHIN: addPhin,
  DRAGON: addDragon,
  CYCLO: addCyclo,
}

/** Sets a model from a file down on what is in `kit`, or else has `work` add ours. */
function topped(kit: Kit, model: Group | null, y: number, work: () => void): Group {
  if (!model) work()
  const whole = kit.build()
  if (model) whole.add(model.translateY(y))
  return whole
}

/**
 * One of the six miniatures from the lobby, in the round. Its base is in the color of whatever its player owns.
 * A model from a file stands on the table by itself, with only a thin ring of that color around it.
 */
export function buildFigure(paints: Paints, token: Token, tolerance = 0.0055): Group {
  const kit = new Kit(tolerance)
  const r = BASE_RADIUS
  const { primary: color } = TOKEN_INK[token]
  const model = modelOf(token.toLowerCase() as Lowercase<Token>, [0.56, 0.76, 0.56], color, undefined, r - 0.032)
  if (model) {
    kit.turned(paints.glaze, [[r - 0.022, 0], [r - 0.018, 0.009], [r + 0.002, 0.009], [r + 0.008, 0]], [0, 0, 0], { color, sides: 48 })
    return kit.build().add(model)
  }
  kit.turned(paints.glaze, [[r - 0.005, 0], [r + 0.008, 0.016], [r + 0.006, 0.05], [r - 0.006, 0.066]], [0, 0, 0], { color, sides: 40 })
  kit.withoutShadow(() => {
    kit.turned(paints.metal, [[r - 0.006, 0.066], [r - 0.012, 0.076], [r - 0.028, 0.076], [r - 0.032, 0.066]], [0, 0, 0], { color: '#e6bd72', sides: 40 })
    kit.turned(paints.glaze, [[r - 0.03, 0.066], [r - 0.045, 0.074], [0, BASE_TOP]], [0, 0, 0], { color, sides: 40 })
  })
  FIGURES[token](kit, paints)
  return kit.build()
}

const COPPER = '#c97d49'
const COPPER_DARK = '#8f4c27'
const STEEL = '#c4c3bb'
const DARK = '#2b1a12'
const CREAM = '#fbeec4'

function addRobot(kit: Kit, paints: Paints): void {
  const { clay, glaze, metal } = paints
  for (const side of [-1, 1]) {
    kit.ball(metal, [0.062, 0.045, 0.08], [side * 0.075, BASE_TOP + 0.02, 0.03], { color: COPPER })
    kit.column(metal, [0.026, 0.026, 0.09], [side * 0.07, 0.1, 0], { color: STEEL, sides: 10 })
    kit.column(metal, [0.032, 0.032, 0.03], [side * 0.162, 0.512, 0], { color: '#d9b066', turn: [0, 0, Math.PI / 2], sides: 14 })
    kit.ball(glaze, 0.03, [side * 0.048, 0.527, 0.112], { color: CREAM, detail: 12 })
    kit.ball(glaze, 0.0155, [side * 0.048 + 0.004, 0.528, 0.134], { color: DARK, detail: 8 })
    kit.ball(clay, 0.005, [side * 0.048 - 0.002, 0.536, 0.148], { color: '#ffffff', detail: 5 })
    for (const y of [0.215, 0.375]) kit.ball(metal, 0.01, [side * 0.1, y, 0.1], { color: '#f3c49a', detail: 6 })
    // Chin strap of the hat.
    kit.rod(clay, [[side * 0.13, 0.6, 0.02], [side * 0.142, 0.5, 0.05], [side * 0.09, 0.425, 0.098], [0, 0.404, 0.112]], 0.0075, { color: '#b5341f' })
  }
  kit.box(metal, [0.27, 0.22, 0.2], [0, 0.185, 0], { color: COPPER, soft: 0.055 })
  kit.box(metal, [0.274, 0.018, 0.204], [0, 0.236, 0], { color: COPPER_DARK, soft: 0.008 })
  kit.column(glaze, [0.06, 0.06, 0.02], [0, 0.3, 0.1], { color: '#c9402c', turn: [Math.PI / 2, 0, 0], sides: 22 })
  kit.sheet(metal, star(0.046), 0.014, [0, 0.311, 0.108], { color: '#f7d774', upright: true })
  // One arm hanging down, one waving.
  kit.rod(metal, [[0.13, 0.365, 0], [0.19, 0.34, 0.02], [0.196, 0.26, 0.05]], 0.026, { color: COPPER })
  kit.ball(metal, 0.036, [0.196, 0.238, 0.056], { color: STEEL, detail: 10 })
  kit.rod(metal, [[-0.13, 0.365, 0], [-0.2, 0.36, 0.03], [-0.232, 0.45, 0.05]], 0.026, { color: COPPER })
  kit.ball(metal, 0.036, [-0.236, 0.476, 0.052], { color: STEEL, detail: 10 })
  for (const [x, y] of [[-0.262, 0.52], [-0.236, 0.53], [-0.21, 0.518]]) kit.ball(metal, [0.011, 0.024, 0.011], [x, y, 0.056], { color: STEEL, detail: 7 })
  kit.column(metal, [0.045, 0.045, 0.04], [0, 0.395, 0], { color: COPPER_DARK })
  kit.box(metal, [0.285, 0.21, 0.225], [0, 0.42, 0], { color: COPPER, soft: 0.07 })
  kit.box(glaze, [0.215, 0.105, 0.05], [0, 0.474, 0.082], { color: DARK, soft: 0.024 })
  kit.rod(clay, [[-0.024, 0.495, 0.11], [0, 0.488, 0.112], [0.024, 0.495, 0.11]], 0.004, { color: CREAM })
  // Nón lá: palm leaves over rings of bamboo. Pushed back, or it would hide the face from above.
  const hat = new Kit(kit.tolerance)
  const [rim, brim, tip] = [0.285, 0, 0.245]
  hat.turned(clay, [[rim, brim], [0.001, tip]], [0, 0, 0], { color: '#f0dcaa', sides: 36 })
  hat.turned(clay, [[0.001, tip - 0.03], [rim - 0.01, brim - 0.002], [rim, brim]], [0, 0, 0], { color: '#c9a868', sides: 36 })
  hat.withoutShadow(() => {
    for (let i = 0; i < 8; i++) {
      const rise = i / 8
      const [color, half] = i === 0 ? ['#9c7a3d', 0.0085] : ['#cbaa69', 0.0042]
      const [r, y] = [rim * (1 - rise), brim + (tip - brim) * rise]
      // Half of each ring is inside of the hat.
      hat.turned(clay, [[r + half, y - half * 0.6], [r + half * 0.7, y + half * 0.8], [r - half, y + half]], [0, 0, 0], { color, sides: 36 })
    }
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8
      const [x, z] = [Math.cos(angle), Math.sin(angle)]
      hat.rod(clay, [[x * rim, brim + 0.002, z * rim], [x * 0.01, tip, z * 0.01]], 0.0026, { color: '#d3b677', sides: 4 })
    }
  })
  hat.ball(clay, 0.014, [0, tip, 0], { color: '#9c7a3d', detail: 8 })
  kit.add(hat, [0, 0.615, -0.045], [-0.5, 0, 0])
}

/** Rolls along z. */
function addWheel(kit: Kit, paints: Paints, [x, y, z]: Vec, radius: number, rim: string, spokes: number): void {
  const upright: Vec = [0, Math.PI / 2, 0]
  kit.ring(paints.clay, radius - 0.016, 0.018, [x, y, z], { color: '#2a201b', turn: upright, sides: 26 })
  kit.withoutShadow(() => {
    kit.ring(paints.metal, radius - 0.034, 0.0075, [x, y, z], { color: rim, turn: upright, sides: 26 })
    kit.column(paints.metal, [0.018, 0.018, 0.05], [x, y - 0.025, z], { color: rim, turn: [0, 0, Math.PI / 2], sides: 10 })
    for (let i = 0; i < spokes; i++) {
      const angle = (i * Math.PI) / spokes
      const [dy, dz] = [Math.sin(angle) * (radius - 0.034), Math.cos(angle) * (radius - 0.034)]
      kit.rod(paints.metal, [[x, y - dy, z - dz], [x, y + dy, z + dz]], 0.0034, { color: rim, sides: 4 })
    }
  })
}

/** Mudguard over a wheel, from the front (0) over the top (PI / 2) to the back. */
function addFender(kit: Kit, paints: Paints, at: Vec, radius: number, from: number, to: number, color: string): void {
  const arc = new TorusGeometry(radius, 0.026, kit.arc(0.026, 2 * Math.PI), kit.arc(radius, to - from), to - from).rotateZ(from).scale(1, 1, 1.25)
  // The torus lies in the xy plane; the wheel turns in the yz plane.
  kit.put(paints.glaze, arc, at, { color, turn: [0, -Math.PI / 2, 0] })
}

function addCub(kit: Kit, paints: Paints): void {
  const { clay, glaze, metal } = paints
  const [red, cream, black] = ['#cf3a29', '#f6ead0', '#33231c']
  const [front, rear, axle] = [0.185, -0.185, BASE_TOP + 0.1]
  addWheel(kit, paints, [0, axle, front], 0.1, STEEL, 9)
  addWheel(kit, paints, [0, axle, rear], 0.1, STEEL, 9)
  addFender(kit, paints, [0, axle, front], 0.112, 0.35, 2.5, red)
  addFender(kit, paints, [0, axle, rear], 0.112, 0.75, 3.0, red)
  // Fork, steering column and the legendary leg shield.
  for (const side of [-1, 1]) {
    kit.rod(metal, [[side * 0.034, axle, front], [side * 0.034, 0.32, 0.135]], 0.0095, { color: STEEL })
    kit.box(clay, [0.085, 0.235, 0.022], [side * 0.062, 0.165, 0.092], { color: cream, soft: 0.01, turn: [-0.2, side * 0.42, 0] })
  }
  kit.rod(glaze, [[0, 0.215, 0.05], [0, 0.31, 0.105], [0, 0.42, 0.1]], 0.033, { color: red })
  // Low step-through frame up to the seat.
  kit.rod(glaze, [[0, 0.33, 0.1], [0, 0.225, 0.04], [0, 0.225, -0.05], [0, 0.29, -0.1]], 0.026, { color: red })
  kit.ball(glaze, [0.052, 0.07, 0.15], [0, 0.285, -0.135], { color: red })
  kit.ball(clay, [0.058, 0.042, 0.066], [0, 0.262, -0.075], { color: cream })
  kit.box(metal, [0.075, 0.07, 0.11], [0, 0.135, 0], { color: '#9b9a93', soft: 0.018 })
  for (let i = 0; i < 4; i++) kit.box(metal, [0.085, 0.007, 0.09], [0, 0.147 + i * 0.014, 0.005], { color: '#d8d7cf', soft: 0 })
  kit.rod(metal, [[0.045, 0.145, 0.05], [0.06, 0.125, -0.02], [0.062, 0.13, -0.12]], 0.011, { color: STEEL })
  kit.rod(metal, [[0.062, 0.13, -0.12], [0.064, 0.15, -0.29]], 0.019, { color: '#dcdbd4' })
  // Seat, rack and tail light.
  kit.box(clay, [0.1, 0.045, 0.13], [0, 0.335, -0.045], { color: black, soft: 0.021, turn: [-0.08, 0, 0] })
  kit.box(clay, [0.105, 0.045, 0.12], [0, 0.345, -0.155], { color: black, soft: 0.021 })
  for (const x of [-0.035, 0, 0.035]) kit.rod(metal, [[x, 0.352, -0.2], [x, 0.356, -0.31]], 0.0052, { color: STEEL })
  kit.rod(metal, [[-0.04, 0.356, -0.31], [0.04, 0.356, -0.31]], 0.0052, { color: STEEL })
  kit.box(glaze, [0.045, 0.03, 0.022], [0, 0.262, -0.285], { color: '#e8622a', soft: 0.008 })
  // Handlebar, headlight, mirrors.
  kit.rod(metal, [[-0.155, 0.455, 0.045], [-0.07, 0.448, 0.085], [0.07, 0.448, 0.085], [0.155, 0.455, 0.045]], 0.0095, { color: STEEL })
  kit.ball(glaze, [0.058, 0.05, 0.062], [0, 0.445, 0.115], { color: red })
  kit.column(metal, [0.044, 0.044, 0.018], [0, 0.436, 0.169], { color: '#e9e8e2', turn: [Math.PI / 2, 0, 0], sides: 20 })
  kit.ball(glaze, [0.037, 0.037, 0.016], [0, 0.445, 0.18], { color: '#fff3c9', detail: 12 })
  for (const side of [-1, 1]) {
    kit.rod(clay, [[side * 0.125, 0.455, 0.06], [side * 0.18, 0.458, 0.033]], 0.0155, { color: black })
    kit.rod(metal, [[side * 0.1, 0.46, 0.07], [side * 0.125, 0.53, 0.06], [side * 0.135, 0.56, 0.055]], 0.0045, { color: '#8a8982' })
    kit.column(metal, [0.03, 0.03, 0.01], [side * 0.14, 0.572, 0.05], { color: '#dfe8ea', turn: [Math.PI / 2, 0, 0], sides: 14 })
    kit.ball(glaze, 0.013, [side * 0.072, 0.4, 0.13], { color: '#f0a03c', detail: 8 })
  }
}

function addPho(kit: Kit, paints: Paints): void {
  const { clay, glaze } = paints
  const [white, cobalt] = ['#fbf7ec', '#2c5b8f']
  kit.turned(
    glaze,
    [[0.09, BASE_TOP], [0.105, BASE_TOP], [0.1, 0.108], [0.15, 0.125], [0.205, 0.175], [0.242, 0.245], [0.258, 0.325], [0.262, 0.332], [0.252, 0.334], [0.236, 0.29], [0.2, 0.26]],
    [0, 0, 0],
    { color: white, sides: 40 },
  )
  // Cobalt painting: two lines under the rim, and lotus flowers all around.
  kit.withoutShadow(() => {
    for (const [r, y, thickness] of [[0.2555, 0.305, 0.0055], [0.2505, 0.283, 0.0026], [0.113, 0.112, 0.004]]) {
      kit.ring(glaze, r, thickness, [0, y, 0], { color: cobalt, turn: [Math.PI / 2, 0, 0], sides: 44 })
    }
  })
  for (let i = 0; i < 9; i++) {
    kit.within([0, 0, 0], (i * Math.PI * 2) / 9, 1, () => {
      for (const [x, y, lean, size] of [[0, 0.222, 0, 1], [-0.024, 0.214, 0.55, 0.85], [0.024, 0.214, -0.55, 0.85], [-0.043, 0.2, 1.05, 0.7], [0.043, 0.2, -1.05, 0.7]]) {
        const reach = Math.sqrt(0.2325 ** 2 - x * x) - (0.222 - y) * 0.6
        kit.ball(glaze, [0.011 * size, 0.03 * size, 0.0045], [x, y, reach], { color: cobalt, detail: 8, turn: [-0.5, 0, lean] })
      }
    })
  }
  kit.column(glaze, [0.24, 0.236, 0.012], [0, 0.283, 0], { color: '#b26a2c', sides: 32 })
  kit.withoutShadow(() => fillBowl(kit, paints))
  // Chopsticks resting on the rim.
  for (const shift of [0, 0.045]) {
    const [near, far]: [Vec, Vec] = [[-0.02 + shift, 0.322, 0.14 + shift * 0.3], [0.33 + shift * 0.8, 0.47, -0.16 + shift]]
    kit.rod(clay, [near, far], 0.0095, { color: '#a4672f' })
    const at = (t: number): Vec => [near[0] + (far[0] - near[0]) * t, near[1] + (far[1] - near[1]) * t, near[2] + (far[2] - near[2]) * t]
    kit.rod(glaze, [at(0.84), at(0.95)], 0.0112, { color: '#b63a26' })
  }
}

function fillBowl(kit: Kit, { clay }: Paints): void {
  // Noodles: loose loops that dip in and out of the broth.
  const random = randomFrom(7)
  for (let i = 0; i < 15; i++) {
    const [cx, cz, r, start] = [(random() - 0.5) * 0.14, (random() - 0.5) * 0.14, 0.05 + random() * 0.075, random() * 6]
    const loop = Array.from({ length: 6 }, (_, k): Vec => {
      const angle = start + k * 0.8
      return [cx + Math.cos(angle) * r, 0.296 + Math.sin(k * 1.4 + i) * 0.006 + i * 0.0007, cz + Math.sin(angle) * r]
    })
    kit.rod(clay, loop, 0.0085, { color: i % 3 ? '#fff4d8' : '#f3dfb4', sides: 6 })
  }
  for (const [x, z, turn] of [[0.075, -0.075, 0.4], [0.12, 0.0, -0.5], [0.02, -0.12, 1.2]]) {
    kit.ball(clay, [0.07, 0.012, 0.045], [x, 0.315, z], { color: '#d98d77', turn: [0.12, turn, 0.1] })
    kit.ball(clay, [0.064, 0.013, 0.036], [x, 0.3185, z], { color: '#96402f', turn: [0.12, turn, 0.1] })
  }
  for (const [x, z, turn, shade] of [[-0.09, -0.08, 0.6, '#4f8b3d'], [-0.13, -0.03, -0.3, '#3f7436'], [-0.06, -0.12, 1.3, '#68a652'], [-0.115, -0.085, 2.2, '#5d9a49']] as const) {
    kit.ball(clay, [0.048, 0.009, 0.023], [x, 0.325, z], { color: shade, turn: [0.2, turn, 0.25] })
  }
  for (const [x, z] of [[-0.02, 0.09], [0.07, 0.1], [-0.1, 0.07], [0.02, 0.15], [-0.06, 0.14], [0.13, 0.08], [0.0, 0.03]]) {
    kit.ring(clay, 0.0125, 0.0052, [x, 0.311, z], { color: '#a9d47c', turn: [Math.PI / 2 + 0.2, 0, 0], sides: 10 })
  }
  for (const [x, z, turn] of [[0.045, 0.055, 0.4], [-0.045, 0.045, 1.9]]) {
    kit.ball(clay, [0.024, 0.008, 0.009], [x, 0.315, z], { color: '#d23c25', turn: [0, turn, 0], detail: 8 })
  }
}

function addPhin(kit: Kit, paints: Paints): void {
  const { clay, glaze, metal, glass } = paints
  const steel = '#dddcd4'
  // From the bottom: condensed milk, where it mixes, coffee.
  kit.withoutShadow(() => {
    kit.column(glaze, [0.119, 0.114, 0.052], [0, BASE_TOP + 0.012, 0], { color: '#f6e6c4', sides: 28, isOpen: true })
    kit.column(glaze, [0.122, 0.119, 0.02], [0, 0.142, 0], { color: '#b9814f', sides: 28, isOpen: true })
    kit.column(glaze, [0.133, 0.122, 0.112], [0, 0.162, 0], { color: '#4a2715', sides: 28 })
    kit.ring(glaze, 0.15, 0.0045, [0, 0.331, 0], { color: '#eef8f4', turn: [Math.PI / 2, 0, 0], sides: 36 })
  })
  for (const [x, z, turn] of [[0.05, 0.05, 0.4], [-0.055, 0.03, 1.1], [0.0, -0.06, 0.1]]) {
    kit.box(glaze, [0.07, 0.07, 0.07], [x, 0.225, z], { color: '#c79b76', soft: 0.012, turn: [0.3, turn, 0.2] })
  }
  kit.turned(
    glass,
    [[0, BASE_TOP], [0.118, BASE_TOP], [0.126, BASE_TOP + 0.01], [0.152, 0.33], [0.147, 0.333], [0.121, BASE_TOP + 0.02]],
    [0, 0, 0],
    { color: '#eaf6f2', sides: 36 },
  )
  // The filter: saucer, cup with two ears, lid with a knob.
  kit.turned(metal, [[0, 0.335], [0.165, 0.335], [0.196, 0.348], [0.2, 0.356], [0.194, 0.358], [0.162, 0.346], [0, 0.346]], [0, 0, 0], { color: steel, sides: 40 })
  kit.turned(metal, [[0.106, 0.346], [0.109, 0.36], [0.113, 0.4], [0.118, 0.404], [0.118, 0.41], [0.114, 0.414], [0.12, 0.505], [0.127, 0.51], [0.127, 0.518]], [0, 0, 0], { color: steel, sides: 36 })
  kit.turned(metal, [[0.134, 0.512], [0.134, 0.53], [0.125, 0.545], [0.085, 0.568], [0.03, 0.58], [0, 0.581]], [0, 0, 0], { color: '#ecebe4', sides: 36 })
  kit.column(metal, [0.012, 0.014, 0.022], [0, 0.578, 0], { color: '#8d8c85' })
  kit.ball(glaze, [0.033, 0.026, 0.033], [0, 0.617, 0], { color: '#2f211a' })
  for (const side of [-1, 1]) {
    kit.rod(metal, [[side * 0.115, 0.485, 0], [side * 0.165, 0.487, 0], [side * 0.182, 0.455, 0], [side * 0.165, 0.42, 0], [side * 0.112, 0.415, 0]], 0.0095, { color: STEEL })
  }
  kit.ball(clay, [0.02, 0.004, 0.006], [0.02, 0.585, 0.06], { color: '#ffffff', detail: 6 })
}

function addDragon(kit: Kit, paints: Paints): void {
  const { clay, glaze, metal } = paints
  const [bronze, light, teal, horn] = ['#cf9a45', '#f0dca2', '#4f8570', '#f1dfae']
  kit.ball(metal, [0.118, 0.15, 0.11], [0, 0.23, -0.015], { color: bronze, detail: 20 })
  kit.ball(clay, [0.082, 0.125, 0.06], [0, 0.222, 0.055], { color: light, detail: 18 })
  for (let i = 0; i < 5; i++) {
    const y = 0.14 + i * 0.036
    const reach = 0.113 - Math.abs(y - 0.222) * 0.22
    kit.rod(clay, [[-0.055, y + 0.004, reach - 0.02], [0, y, reach], [0.055, y + 0.004, reach - 0.02]], 0.0035, { color: '#b89a55' })
  }
  // The tail tapers as it curls up beside the body.
  const tail: Vec[] = [[0.06, 0.125, -0.09], [0.13, 0.112, -0.115], [0.185, 0.118, -0.09], [0.218, 0.155, -0.05], [0.222, 0.205, -0.02], [0.2, 0.25, -0.01]]
  const beads = kit.steps(0.44, 26)
  for (let i = 0; i < beads; i++) {
    const t = (i / (beads - 1)) * (tail.length - 1)
    const [a, b] = [tail[Math.floor(t)], tail[Math.min(Math.floor(t) + 1, tail.length - 1)]]
    const mix = t % 1
    kit.ball(metal, 0.047 - (i / (beads - 1)) * 0.031, [0, 1, 2].map((axis) => a[axis] + (b[axis] - a[axis]) * mix) as unknown as Vec, { color: bronze, detail: 10 })
  }
  for (const [x, y, lean] of [[0.2, 0.3, 0.15], [0.225, 0.285, -0.55], [0.172, 0.285, 0.75]]) {
    kit.column(clay, [0.002, 0.02, 0.075], [x, y - 0.03, -0.01], { color: teal, turn: [0, 0, lean], sides: 8 })
  }
  for (const side of [-1, 1]) {
    kit.ball(metal, [0.055, 0.042, 0.075], [side * 0.078, BASE_TOP + 0.025, 0.055], { color: bronze })
    for (const dx of [-0.026, 0, 0.026]) kit.ball(clay, [0.0095, 0.011, 0.017], [side * 0.078 + dx, BASE_TOP + 0.014, 0.124], { color: '#fff0c2', detail: 7 })
    kit.rod(metal, [[side * 0.1, 0.305, 0.03], [side * 0.128, 0.262, 0.085], [side * 0.072, 0.246, 0.142]], 0.025, { color: bronze })
    // Horns with one branch.
    kit.rod(clay, [[side * 0.052, 0.585, -0.02], [side * 0.078, 0.655, -0.035], [side * 0.07, 0.72, -0.02]], 0.013, { color: horn })
    kit.rod(clay, [[side * 0.075, 0.645, -0.033], [side * 0.112, 0.685, -0.03]], 0.01, { color: horn })
    kit.ball(glaze, 0.041, [side * 0.06, 0.538, 0.08], { color: '#fffaf0' })
    kit.ball(glaze, 0.026, [side * 0.063, 0.541, 0.101], { color: '#33230f', detail: 12 })
    kit.ball(clay, 0.0085, [side * 0.063 - 0.008, 0.553, 0.123], { color: '#ffffff', detail: 6 })
    kit.rod(clay, [[side * 0.032, 0.587, 0.086], [side * 0.066, 0.592, 0.084], [side * 0.101, 0.563, 0.079]], 0.0105, { color: teal })
    kit.ball(metal, [0.05, 0.03, 0.016], [side * 0.145, 0.525, -0.015], { color: bronze, turn: [0, 0, side * 0.35], detail: 10 })
    kit.ball(clay, 0.0085, [side * 0.027, 0.478, 0.165], { color: '#4a3a15', detail: 7 })
    kit.rod(clay, [[side * 0.06, 0.452, 0.14], [side * 0.13, 0.442, 0.13], [side * 0.17, 0.405, 0.1], [side * 0.195, 0.415, 0.085]], 0.0052, { color: horn })
    kit.column(clay, [0.011, 0.001, 0.026], [side * 0.042, 0.42, 0.146], { color: '#fffaf0', sides: 6 })
  }
  kit.ball(metal, [0.13, 0.112, 0.115], [0, 0.505, -0.005], { color: bronze, detail: 20 })
  kit.ball(clay, [0.084, 0.05, 0.072], [0, 0.46, 0.098], { color: '#e6c981', detail: 16 })
  kit.rod(clay, [[-0.066, 0.45, 0.138], [-0.03, 0.436, 0.164], [0.03, 0.436, 0.164], [0.066, 0.45, 0.138]], 0.0046, { color: '#6b4d1b' })
  // Mane, from the forehead down the back.
  for (const [y, z, size, lean] of [[0.62, 0.0, 0.085, 0.15], [0.6, -0.06, 0.095, -0.5], [0.545, -0.11, 0.1, -1], [0.475, -0.125, 0.095, -1.35], [0.4, -0.12, 0.085, -1.5], [0.325, -0.125, 0.075, -1.5], [0.255, -0.125, 0.065, -1.6]]) {
    for (const x of [-0.045, 0, 0.045]) {
      kit.put(clay, new CylinderGeometry(0, size * 0.3, size, 7, 1, true).translate(0, size * 0.35, 0), [x, y, z], {
        color: x === 0 ? '#5d9880' : teal,
        turn: [lean, 0, -x * 9],
      })
    }
  }
  kit.ball(glaze, 0.056, [0, 0.262, 0.158], { color: '#c9331f', detail: 18 })
}

function addCyclo(kit: Kit, paints: Paints): void {
  const { clay, glaze, metal, oak } = paints
  const [teal, red, wood, black] = ['#4f9a8c', '#cf3a29', '#b3743f', '#33231c']
  const axle = BASE_TOP + 0.098
  for (const side of [-1, 1]) addWheel(kit, paints, [side * 0.142, axle, 0.075], 0.098, '#dcab68', 5)
  addWheel(kit, paints, [0, axle, -0.2], 0.098, '#dcab68', 5)
  kit.rod(metal, [[-0.142, axle, 0.075], [0.142, axle, 0.075]], 0.009, { color: STEEL })
  // Bench: wooden box, cushions, foot board.
  kit.box(oak, [0.23, 0.05, 0.19], [0, 0.19, 0.075], { color: wood, soft: 0.012 })
  kit.box(glaze, [0.21, 0.045, 0.165], [0, 0.236, 0.085], { color: red, soft: 0.02 })
  kit.box(glaze, [0.21, 0.17, 0.04], [0, 0.255, -0.005], { color: red, soft: 0.018, turn: [-0.18, 0, 0] })
  kit.box(oak, [0.24, 0.2, 0.022], [0, 0.22, -0.035], { color: wood, soft: 0.01, turn: [-0.18, 0, 0] })
  for (const x of [-0.052, 0.052]) kit.rod(clay, [[x, 0.268, 0.012], [x, 0.415, -0.012]], 0.0032, { color: '#8d2417' })
  kit.box(oak, [0.18, 0.016, 0.1], [0, 0.118, 0.225], { color: wood, soft: 0.006 })
  for (const side of [-1, 1]) {
    kit.rod(clay, [[side * 0.105, 0.2, 0.165], [side * 0.09, 0.125, 0.2]], 0.0095, { color: wood })
    kit.rod(clay, [[side * 0.122, 0.33, -0.02], [side * 0.126, 0.335, 0.08], [side * 0.122, 0.3, 0.15], [side * 0.115, 0.215, 0.16]], 0.0115, { color: wood })
    addFender(kit, paints, [side * 0.142, axle, 0.075], 0.108, 0.5, 2.7, teal)
  }
  // Folding hood: a shell of cloth on five ribs.
  const [hinge, radius, from, to]: [Vec, number, number, number] = [[0, 0.315, -0.02], 0.225, 0.42, 2.55]
  const shell = new Shape()
  shell.absarc(0, 0, radius, from, to, false)
  shell.absarc(0, 0, radius - 0.012, to, from, true)
  kit.sheet(clay, shell, 0.27, [-0.135, hinge[1], hinge[2]], { color: teal, upright: true, turn: [0, Math.PI / 2, 0], curve: kit.arc(radius, to - from) })
  for (let i = 0; i < 5; i++) {
    const angle = from + ((to - from) * i) / 4
    const [y, z] = [hinge[1] + Math.sin(angle) * (radius + 0.002), hinge[2] - Math.cos(angle) * (radius + 0.002)]
    kit.rod(clay, [[-0.137, y, z], [0.137, y, z]], 0.0075, { color: i % 4 ? '#357467' : '#f0e0bb' })
    for (const side of [-1, 1]) kit.rod(clay, [[side * 0.137, hinge[1], hinge[2]], [side * 0.137, y, z]], 0.0042, { color: '#357467' })
  }
  for (const side of [-1, 1]) {
    const cheek = new Shape()
    cheek.moveTo(0, 0).absarc(0, 0, radius - 0.006, 1.6, to, false)
    kit.sheet(clay, cheek, 0.008, [side * 0.132 - 0.004, hinge[1], hinge[2]], { color: '#5fae9f', upright: true, turn: [0, Math.PI / 2, 0], curve: kit.arc(radius, to - 1.6) })
    kit.ball(metal, 0.014, [side * 0.142, hinge[1], hinge[2]], { color: '#e0b565', detail: 8 })
  }
  // The driver sits behind and steers by the back of the bench.
  kit.rod(clay, [[0, axle, -0.2], [0, 0.3, -0.19], [0, 0.385, -0.2]], 0.0115, { color: wood })
  kit.rod(clay, [[0, 0.205, -0.015], [0, 0.2, -0.1], [0, 0.29, -0.19]], 0.0115, { color: wood })
  kit.rod(clay, [[0, 0.155, -0.08], [0, axle, -0.2]], 0.009, { color: wood })
  kit.ball(clay, [0.042, 0.02, 0.07], [0, 0.398, -0.205], { color: black })
  kit.ball(clay, [0.055, 0.02, 0.035], [0, 0.4, -0.24], { color: black })
  kit.rod(metal, [[-0.1, 0.375, -0.075], [-0.085, 0.385, -0.105], [0.085, 0.385, -0.105], [0.1, 0.375, -0.075]], 0.0085, { color: STEEL })
  kit.column(metal, [0.032, 0.032, 0.012], [0.02, 0.145, -0.085], { color: '#d9ac4e', turn: [0, 0, Math.PI / 2], sides: 14 })
}

// ---------- Buildings ----------

// Whatever a player builds has a roof, awnings, frames and a base in their colors. It stands at the outer edge of
// its tile. Its back, on the near sides of the board, is towards the name and has to stay low; see the test.

/** Chỉ đất: a low painted fence around the plot, and a small board. */
export function buildLot(paints: Paints, { primary, accent }: TokenInk, tolerance?: number): Group {
  const kit = new Kit(tolerance)
  const { clay } = paints
  const [w, d] = [0.42, 0.135]
  const post = (x: number, z: number) => {
    kit.box(clay, [0.026, 0.1, 0.026], [x, 0, z], { color: accent, only: WALLS })
    kit.column(clay, [0.002, 0.018, 0.016], [x, 0.1, z], { color: accent, sides: 4, turn: [0, Math.PI / 4, 0] })
  }
  for (const z of [-d, d]) for (const x of [-w, -w / 2, 0, w / 2, w]) post(x, z)
  for (const y of [0.028, 0.066]) {
    for (const z of [-d, d]) kit.box(clay, [2 * w, 0.022, 0.012], [0, y, z], { color: primary, only: [TOP, FRONT, BACK] })
    for (const x of [-w, w]) kit.box(clay, [0.012, 0.022, 2 * d], [x, y, 0], { color: primary, only: [TOP, RIGHT, LEFT] })
  }
  kit.box(clay, [0.03, 0.2, 0.024], [0, 0, 0], { color: '#7a5330', soft: 0.004 })
  kit.box(clay, [0.37, 0.205, 0.026], [0, 0.13, 0], { color: accent, soft: 0.01 })
  kit.box(clay, [0.332, 0.167, 0.03], [0, 0.149, 0.004], { color: primary, only: [FRONT] })
  const home = new Shape()
  home.moveTo(-0.046, -0.052).lineTo(0.046, -0.052).lineTo(0.046, 0.004).lineTo(0.072, 0.004).lineTo(0, 0.062).lineTo(-0.072, 0.004).lineTo(-0.046, 0.004)
  kit.sheet(clay, home, 0.006, [0, 0.231, 0.019], { color: '#fffaf0', upright: true })
  return kit.build()
}

/** Biển rao bán: a post with an arm, from which a brass plate hangs. Its foot is in the middle. */
export function buildSalePost(paints: Paints): Group {
  const model = modelOf('for-sale-sign', [0.36, 0.5, 0.2], '#ffffff')
  if (model) return model
  const kit = new Kit()
  const { oak, clay } = paints
  const x = 0.1
  kit.box(oak, [0.05, 0.5, 0.05], [x, 0, 0], { color: '#b9834a', soft: 0.008 })
  kit.column(clay, [0.004, 0.034, 0.03], [x, 0.5, 0], { color: '#8b5a2b', sides: 4, turn: [0, Math.PI / 4, 0] })
  kit.box(oak, [0.34, 0.035, 0.035], [x - 0.14, 0.42, 0], { color: '#a8743f', soft: 0.006 })
  for (const side of [-1, 1]) kit.box(clay, [0.012, 0.06, 0.012], [x - 0.17 + side * 0.08, 0.37, 0], { color: '#6e4320', soft: 0 })
  // Painted like brass, because metal would stay dark while everything else on the tile is lit.
  kit.box(oak, [0.27, 0.19, 0.03], [x - 0.17, 0.185, 0], { color: '#8b5a2b', soft: 0.008 })
  kit.box(clay, [0.23, 0.15, 0.034], [x - 0.17, 0.205, 0], { color: '#e0b04e', soft: 0.006 })
  kit.column(clay, [0.046, 0.046, 0.006], [x - 0.17, 0.28, 0.017], { color: '#b8422c', sides: 20, turn: [Math.PI / 2, 0, 0] })
  return kit.build()
}

const BASE_HEIGHT = 0.036

/** Đế: a slab in the owner's color, on which everything that `work` adds stands. A file called `name` replaces all but the slab. */
function onBase(
  paints: Paints,
  { primary }: TokenInk,
  tolerance: number | undefined,
  name: ModelName,
  [width, height]: readonly [number, number],
  work: (kit: Kit) => void,
): Group {
  const kit = new Kit(tolerance)
  kit.box(paints.clay, [width, 0.04, 0.33], [0, 0, 0], { color: primary, soft: 0.012, isMound: true })
  const model = modelOf(name, [width - 0.06, height, 0.3], primary, 0.35)
  return topped(kit, model, BASE_HEIGHT, () => kit.within([0, BASE_HEIGHT, 0], 0, 1, () => work(kit)))
}

const WALL = '#fbedcf'
const PLASTER = '#fffaf0'
const PLINTH = '#cdbb95'

/** A window between two open shutters. `at` is the middle of the sill. */
function addWindow(kit: Kit, paints: Paints, { primary }: TokenInk, [x, y, z]: Vec, [w, h]: readonly [number, number]): void {
  const only = [FRONT]
  kit.box(paints.clay, [w, h, 0.01], [x, y, z], { color: '#33291f', only })
  kit.box(paints.clay, [0.005, h, 0.013], [x, y, z], { color: PLASTER, only })
  for (const side of [-1, 1]) {
    kit.box(paints.clay, [w * 0.52, h + 0.008, 0.012], [x + side * w * 0.77, y - 0.004, z + 0.004], { color: primary, only: [RIGHT, LEFT, FRONT] })
  }
  kit.box(paints.clay, [w * 2.1, 0.01, 0.022], [x, y - 0.012, z + 0.004], { color: primary, only: [TOP, FRONT] })
}

function addDoor(kit: Kit, paints: Paints, { primary }: TokenInk, [x, y, z]: Vec, [w, h]: readonly [number, number]): void {
  const only = [FRONT]
  kit.box(paints.clay, [w + 0.028, h + 0.015, 0.01], [x, y, z], { color: primary, only })
  kit.box(paints.clay, [w, h, 0.014], [x, y, z], { color: '#7a4522', only })
  kit.box(paints.clay, [0.004, h - 0.008, 0.016], [x, y, z], { color: '#3f2110', only })
}

/** Mái hiên: striped cloth over a door or a shop window. `at` is the middle of its upper edge. */
function addAwning(kit: Kit, paints: Paints, { primary, accent }: TokenInk, [x, y, z]: Vec, width: number, reach = 0.07): void {
  const count = Math.max(Math.round(width / 0.054) * 2 + 1, 3)
  const step = width / count
  for (let i = 0; i < count; i++) {
    const at: Vec = [x + (i - (count - 1) / 2) * step, y - reach * 0.21, z + reach * 0.43]
    kit.box(paints.clay, [step, 0.008, reach], at, { color: i % 2 ? accent : primary, only: [TOP, FRONT], turn: [0.42, 0, 0] })
  }
}

/** Closes the triangle under a gable roof whose ridge runs along x. `at` is the middle of the eaves. */
function addGables(kit: Kit, paints: Paints, [width, rise, depth]: Vec, [x, y, z]: Vec): void {
  const gable = new Shape()
  gable.moveTo(-depth / 2, 0).lineTo(depth / 2, 0).lineTo(0, rise)
  kit.sheet(paints.clay, gable, width, [x - width / 2, y, z], { color: WALL, upright: true, turn: [0, Math.PI / 2, 0] })
}

/** Cấp 1: one storey under a tiled roof. */
export const buildHouse = (paints: Paints, ink: TokenInk, tolerance?: number): Group =>
  onBase(paints, ink, tolerance, 'house-lv1', [0.54, 0.34], (kit) => {
    const { clay } = paints
    const [height, front] = [0.17, 0.115]
    kit.box(clay, [0.4, height, 0.22], [0, 0, 0], { color: WALL, soft: 0.008 })
    kit.box(clay, [0.412, 0.026, 0.232], [0, 0, 0], { color: PLINTH, soft: 0.004 })
    addDoor(kit, paints, ink, [0, 0.01, front], [0.076, 0.112])
    for (const x of [-0.128, 0.128]) addWindow(kit, paints, ink, [x, 0.062, front - 0.004], [0.05, 0.062])
    addAwning(kit, paints, ink, [0, 0.15, front], 0.135)
    gableRoof(kit, paints, [0.48, 0.14, 0.32], [0, height, 0], { rows: 24, color: ink.roof })
    addGables(kit, paints, [0.38, 0.13, 0.22], [0, height - 0.004, 0])
  })

/** Cấp 2: a villa of two storeys, one wing towards the street and a tiled porch next to it. */
export const buildVilla = (paints: Paints, ink: TokenInk, tolerance?: number): Group =>
  onBase(paints, ink, tolerance, 'house-lv2', [0.76, 0.44], (kit) => {
    const { clay } = paints
    const [ground, height] = [0.15, 0.284]
    const [back, front, wing] = [-0.02, 0.08, 0.13]
    kit.box(clay, [0.68, 0.024, 0.3], [0, 0, 0], { color: PLINTH, soft: 0.004 })
    kit.box(clay, [0.62, height, 0.2], [0, 0.01, back], { color: WALL, soft: 0.008 })
    kit.box(clay, [0.24, height, 0.25], [-0.19, 0.01, 0], { color: WALL, soft: 0.008 })
    // The line between the storeys, and the one under the roof.
    for (const y of [ground, height - 0.008]) {
      kit.box(clay, [0.632, 0.016, 0.212], [0, y, back], { color: ink.accent, only: WALLS })
      kit.box(clay, [0.252, 0.016, 0.262], [-0.19, y, 0], { color: ink.accent, only: WALLS })
    }
    addWindow(kit, paints, ink, [-0.19, 0.055, wing - 0.004], [0.06, 0.07])
    addWindow(kit, paints, ink, [-0.19, 0.188, wing - 0.004], [0.06, 0.068])
    for (const x of [0.03, 0.21]) addWindow(kit, paints, ink, [x, 0.188, front], [0.056, 0.068])
    addDoor(kit, paints, ink, [0.03, 0.02, front + 0.002], [0.076, 0.1])
    addWindow(kit, paints, ink, [0.21, 0.055, front], [0.056, 0.065])
    for (const x of [-0.04, 0.125, 0.3]) kit.column(clay, [0.0125, 0.0145, 0.115], [x, 0.02, 0.145], { color: PLASTER, sides: 10, isOpen: true })
    kit.box(clay, [0.375, 0.014, 0.018], [0.13, 0.128, 0.145], { color: PLASTER, soft: 0 })
    const porch = new BoxGeometry(0.41, 0.014, 0.12)
    const { uv } = porch.attributes
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.23, uv.getY(i) * 0.36)
    kit.put(paints.shingles, porch, [0.13, 0.156, 0.117], { color: ink.roof, turn: [0.32, 0, 0] })

    gableRoof(kit, paints, [0.69, 0.13, 0.27], [0, height + 0.005, back], { rows: 24, color: ink.roof })
    addGables(kit, paints, [0.6, 0.12, 0.2], [0, height, back])
    // Its ridge ends at the one of the main roof.
    kit.within([-0.19, 0, 0.055], Math.PI / 2, 1, () => {
      gableRoof(kit, paints, [0.19, 0.13, 0.32], [0, height + 0.005, 0], { rows: 24, color: ink.roof })
      addGables(kit, paints, [0.145, 0.12, 0.24], [0, height, 0])
    })
  })

/** Cấp 3: a grand hotel, three storeys under three tiers of swept roofs, the upper ones closer to the front. */
export const buildHotel = (paints: Paints, ink: TokenInk, tolerance?: number): Group =>
  onBase(paints, ink, tolerance, 'hotel-lv3', [0.92, 0.54], (kit) => {
    const { clay, wall, glaze, metal } = paints
    const [cream, stone, glass, gold] = ['#fff3d8', '#d6c7a6', '#5e93a3', '#e8b64a']
    const color = ink.roof
    kit.box(clay, [0.86, 0.03, 0.31], [0, 0, 0], { color: stone, soft: 0.01 })
    kit.box(clay, [0.22, 0.012, 0.04], [0, 0.026, 0.135], { color: ink.primary, soft: 0 })
    kit.box(wall, [0.74, 0.12, 0.19], [0, 0.03, -0.02], { color: cream, soft: 0.008 })
    kit.box(wall, [0.54, 0.11, 0.15], [0, 0.17, 0.015], { color: cream, soft: 0.008 })
    kit.box(wall, [0.36, 0.1, 0.12], [0, 0.285, 0.06], { color: cream, soft: 0.008 })
    for (const x of [-0.36, -0.235, -0.115, 0.115, 0.235, 0.36]) {
      kit.column(glaze, [0.0145, 0.016, 0.12], [x, 0.03, 0.125], { color: ink.primary, sides: 10, isOpen: true })
      kit.column(clay, [0.02, 0.022, 0.014], [x, 0.03, 0.125], { color: stone, sides: 10 })
    }
    addDoor(kit, paints, ink, [0, 0.03, 0.077], [0.13, 0.092])
    const panes = (count: number, step: number, y: number, z: number, [w, h]: readonly [number, number]) => {
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) / 2) * step
        kit.box(clay, [w + 0.02, h + 0.02, 0.012], [x, y - 0.01, z], { color: ink.primary, only: [FRONT] })
        kit.box(glaze, [w, h, 0.015], [x, y, z], { color: glass, only: [FRONT] })
      }
    }
    for (const side of [-1, 1]) {
      kit.within([side * 0.235, 0, 0], 0, 1, () => panes(2, 0.115, 0.066, 0.076, [0.062, 0.054]))
      // Lanterns between the columns.
      kit.ball(glaze, [0.02, 0.023, 0.02], [side * 0.175, 0.112, 0.135], { color: gold, detail: 10 })
    }
    panes(5, 0.1, 0.206, 0.091, [0.052, 0.05])
    panes(3, 0.1, 0.316, 0.121, [0.05, 0.046])
    sweptRoof(kit, paints, [0.86, 0.062, 0.36], [0, 0.148, 0], { rows: 22, lift: 0.032, ridge: 0.8, color })
    sweptRoof(kit, paints, [0.7, 0.056, 0.27], [0, 0.27, 0.028], { rows: 22, lift: 0.028, ridge: 0.76, color })
    sweptRoof(kit, paints, [0.54, 0.115, 0.23], [0, 0.38, 0.065], { rows: 22, lift: 0.028, ridge: 0.6, color })
    // Five stars over the entrance.
    kit.box(clay, [0.33, 0.06, 0.016], [0, 0.166, 0.162], { color: mixed(ink.primary, '#1c0f06', 0.45), soft: 0, turn: [-0.35, 0, 0] })
    for (let i = -2; i <= 2; i++) kit.put(metal, new ShapeGeometry(star(0.026)), [i * 0.06, 0.195, 0.175], { color: '#ffd76a', turn: [-0.35, 0, 0] })
    kit.ball(metal, [0.022, 0.03, 0.022], [0, 0.515, 0.065], { color: gold, detail: 10 })
  })

/** The tower's bundle of square tubes, each ending at its own height. `height` is that of the tallest, which has so many `storeys`. */
export function addLandmark81(kit: Kit, paints: Paints, height: number, width: number, storeys = 22): void {
  const { clay, glaze, metal } = paints
  const step = width / 5
  const HEIGHTS = [
    [0.3, 0.46, 0.4, 0.5, 0.34],
    [0.52, 0.68, 0.82, 0.62, 0.44],
    [0.42, 0.88, 1, 0.92, 0.58],
    [0.48, 0.74, 0.86, 0.7, 0.4],
    [0.32, 0.42, 0.54, 0.38, 0.28],
  ]
  kit.box(clay, [width * 1.5, height * 0.03, width * 1.5], [0, 0, 0], { color: '#cfc3a8', soft: width * 0.02 })
  kit.box(clay, [width * 1.28, height * 0.055, width * 1.28], [0, height * 0.03, 0], { color: '#e9dfc6', soft: width * 0.02 })
  for (const [row, line] of HEIGHTS.entries()) {
    for (const [column, share] of line.entries()) {
      const [x, z, h] = [(column - 2) * step, (row - 2) * step, share * height]
      // A side that a taller neighbor covers cannot be seen.
      const covers = [[RIGHT, line[column + 1]], [LEFT, line[column - 1]], [FRONT, HEIGHTS[row + 1]?.[column]], [BACK, HEIGHTS[row - 1]?.[column]]]
      const open = (up: number) => covers.flatMap(([side, neighbor = 0]) => (neighbor * height < up ? [side!] : []))
      kit.box(glaze, [step * 0.97, h, step * 0.97], [x, 0.03, z], { color: (row + column) % 2 ? '#6f9db3' : '#8ab3c4', only: [TOP, ...open(h)] })
      // Pale floor lines, close enough together to look like storeys.
      const floors = Math.max(Math.round((h / height) * storeys), 3)
      const thickness = height * 0.0045
      kit.withoutShadow(() => {
        for (let i = 1; i <= floors; i++) {
          const up = (h * i) / floors
          kit.box(clay, [step, thickness, step], [x, 0.03 + up - thickness * 0.8, z], { color: '#f3efe2', only: i < floors ? open(up) : [TOP, ...open(up)] })
        }
      })
    }
  }
  kit.column(metal, [step * 0.1, step * 0.3, height * 0.1], [0, height + 0.02, 0], { color: '#cfd6d6', sides: 8 })
  kit.column(metal, [0.002, step * 0.09, height * 0.12], [0, height * 1.11, 0], { color: '#e6e3d8', sides: 6 })
}

/** The hotel of the tile that bears the tower's name: the tower above a shopping arcade. */
export const buildLandmarkHotel = (paints: Paints, ink: TokenInk, tolerance?: number): Group =>
  onBase(paints, ink, tolerance, 'landmark81', [0.86, 0.6], (kit) => {
    const { clay, glaze } = paints
    kit.box(clay, [0.78, 0.09, 0.24], [0, 0, 0], { color: WALL, soft: 0.01 })
    for (let i = 0; i < 6; i++) kit.box(glaze, [0.1, 0.055, 0.012], [(i - 2.5) * 0.122, 0.012, 0.12], { color: '#5e93a3', only: [FRONT] })
    kit.box(clay, [0.82, 0.026, 0.27], [0, 0.088, 0], { color: ink.roof, soft: 0.006 })
    addAwning(kit, paints, ink, [0, 0.086, 0.126], 0.76, 0.05)
    kit.within([0, 0, 0.035], 0, 1, () => addLandmark81(kit, paints, 0.47, 0.2, 14))
  })

// ---------- Marks on a tile ----------

/** The card of a tile that belongs to somebody, to be laid on top of the plain one. Its print has yet to come. */
export function buildFace(grain: Texture): Mesh<BufferGeometry, MeshStandardMaterial> {
  // Leaves out the rounded edges of the card below.
  const shape = new ShapeGeometry(roundedRect(0.946, TILE_DEPTH - 0.054, 0.045), 4)
  const { position, uv } = shape.attributes
  const fibres = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    const [right, up] = [position.getX(i), position.getY(i)]
    uv.setXY(i, right + 0.5, up / TILE_DEPTH + 0.5)
    fibres.set([right * 1.6, up * 1.6], i * 2)
  }
  shape.setAttribute('uv1', new BufferAttribute(fibres, 2))
  const paper = new MeshStandardMaterial({ bumpMap: grain, roughnessMap: grain, bumpScale: 0.35 })
  const face = new Mesh(shape.rotateX(-Math.PI / 2), paper)
  face.receiveShadow = true
  return face
}

/** A band in the owner's color, for stations and companies: nobody builds there. */
export function buildOwnerMark(paints: Paints, { primary }: TokenInk): Group {
  const kit = new Kit()
  kit.box(paints.clay, [0.9, 0.05, 0.08], [0, 0, 0], { color: primary, soft: 0.012 })
  return kit.build()
}

/**
 * The brass border of a tile whose owner has the whole color. Tiles of one color that lie next to
 * each other share a border, so the side towards such a neighbor stays open.
 */
export function buildMonopolyTrim(paints: Paints, isLeftOpen: boolean, isRightOpen: boolean): Group {
  const kit = new Kit()
  const [size, color] = [0.055, '#edbb4c']
  const [x, z] = [0.5 - size / 2, TILE_DEPTH / 2 - size / 2]
  const [left, right] = [isLeftOpen ? -0.5 : size / 2 - 0.5, isRightOpen ? 0.5 : 0.5 - size / 2]
  for (const side of [-1, 1]) {
    kit.box(paints.metal, [right - left, 0.045, size], [(left + right) / 2, 0, side * z], { color, soft: 0.014 })
    if (side < 0 ? isLeftOpen : isRightOpen) continue
    kit.box(paints.metal, [size, 0.045, 2 * z], [side * x, 0, 0], { color, soft: 0.014 })
    for (const end of [-z, z]) kit.ball(paints.metal, [0.052, 0.034, 0.052], [side * x, 0.045, end], { color: '#ffdc7d', detail: 10, isMound: true })
  }
  return kit.build()
}

/** Bamboo poles with a string of lanterns between them, and a board that says what they are for. */
export function buildFestival(paints: Paints): Group {
  const kit = new Kit()
  const { clay, glaze } = paints
  const [half, top] = [0.44, 0.98]
  for (const side of [-1, 1]) {
    kit.column(clay, [0.016, 0.02, top + 0.05], [side * half, 0, 0], { color: '#b9a04e', sides: 9 })
    for (const y of [0.2, 0.42, 0.64, 0.86]) kit.ring(clay, 0.0185, 0.005, [side * half, y, 0], { color: '#8d7630', turn: [Math.PI / 2, 0, 0], sides: 10 })
    kit.column(clay, [0.045, 0.055, 0.05], [side * half, 0, 0], { color: '#a43a26', sides: 12 })
  }
  const sag = (x: number) => top - 0.13 * (1 - (x / half) ** 2)
  kit.rod(clay, [-1, -0.5, 0, 0.5, 1].map((t): Vec => [t * half, sag(t * half), 0]), 0.0055, { color: '#6b3d1f' })
  for (const [i, x] of [-0.33, -0.2, 0.2, 0.33].entries()) {
    const color = i % 3 ? '#f0b437' : '#d3331f'
    const y = sag(x) - 0.085
    kit.ball(glaze, [0.054, 0.06, 0.054], [x, y, 0], { color })
    for (const dy of [-0.055, 0.055]) kit.column(clay, [0.024, 0.024, 0.014], [x, y + dy - 0.007, 0], { color: '#e8c777', sides: 10 })
    kit.column(clay, [0.004, 0.011, 0.055], [x, y - 0.115, 0], { color: '#e8c777', sides: 6 })
  }
  const gate = kit.build()
  const sign = new Mesh(
    new PlaneGeometry(0.24, 0.17),
    new MeshStandardMaterial({ map: signboard('x2', '#b32a19', 0.24 / 0.17, '#ffe9ad'), roughness: 0.7, side: DoubleSide }),
  )
  sign.position.set(0, sag(0) - 0.09, 0)
  sign.castShadow = true
  return gate.add(sign)
}

/** Road works with a warning sign: no electricity here. */
export function buildBlackout(paints: Paints): Group {
  const kit = new Kit()
  const { clay } = paints
  const [cream, red] = ['#fbf3df', '#c0392b']
  for (const side of [-1, 1]) {
    for (const z of [-0.07, 0.07]) kit.rod(clay, [[side * 0.31, 0.3, 0], [side * 0.33, 0.01, z]], 0.014, { color: '#7a5a3c' })
  }
  for (let i = 0; i < 9; i++) kit.box(clay, [0.085, 0.09, 0.03], [-0.34 + i * 0.085, 0.2, 0], { color: i % 2 ? cream : red, soft: 0.004 })
  const triangle = (size: number) => {
    const shape = new Shape()
    shape.moveTo(-size, -size * 0.58).lineTo(size, -size * 0.58).lineTo(0, size * 1.15)
    return shape
  }
  kit.column(clay, [0.012, 0.012, 0.2], [0, 0.28, -0.012], { color: '#7a5a3c', sides: 8 })
  kit.sheet(clay, triangle(0.155), 0.02, [0, 0.45, -0.012], { color: DARK, upright: true, bevel: 0.004 })
  kit.sheet(clay, triangle(0.122), 0.022, [0, 0.45, -0.01], { color: '#f3c22f', upright: true, bevel: 0.004 })
  const bolt = new Shape()
  bolt.moveTo(0.016, 0.075).lineTo(-0.036, -0.006).lineTo(-0.004, -0.004).lineTo(-0.018, -0.056).lineTo(0.036, 0.022).lineTo(0.004, 0.02)
  kit.sheet(clay, bolt, 0.012, [0, 0.45, 0.01], { color: DARK, upright: true })
  return kit.build()
}

/**
 * The clock of the match: a slate in a walnut frame with a line of old brass, on two short posts. It leans back, so
 * that it can also be read from right above.
 */
export function buildClock(paints: Paints): { root: Group; write: ReturnType<typeof clockFace>['write'] } {
  const [width, slope, tilt, lift] = [2.1, 0.9, MathUtils.degToRad(35), 0.28]
  const [walnut, brass] = ['#6b4128', '#c79a50']
  const middle = lift + (slope * Math.cos(tilt)) / 2
  const kit = new Kit()
  for (const side of [-1, 1]) {
    const [x, z] = [side * 0.7, 0.1]
    kit.turned(paints.metal, [[0, 0], [0.115, 0], [0.12, 0.03], [0.085, 0.065], [0.066, 0.09], [0, 0.09]], [x, 0, z], { color: brass })
    // Ends inside the board.
    kit.column(paints.oak, [0.05, 0.058, middle - 0.24], [x, 0.08, z], { color: walnut })
    kit.ring(paints.metal, 0.056, 0.012, [x, 0.27, z], { color: brass, turn: [Math.PI / 2, 0, 0] })
  }
  // Built upright, and then leant back.
  const board = new Kit()
  const [rail, w, h] = [0.11, width - 0.22, slope - 0.22]
  board.box(paints.oak, [width - 0.04, slope - 0.04, 0.06], [0, 0.02 - slope / 2, -0.03], { color: '#4f2e1b', soft: 0.02 })
  for (const side of [-1, 1]) {
    board.box(paints.oak, [width, rail, 0.12], [0, side * (slope - rail) / 2 - rail / 2, 0.01], { color: walnut, soft: 0.025 })
    board.box(paints.oak, [rail, slope, 0.12], [side * (width - rail) / 2, -slope / 2, 0.01], { color: walnut, soft: 0.025 })
    board.box(paints.metal, [w + 0.03, 0.03, 0.03], [0, (side * h) / 2 - 0.015, 0.045], { color: brass, soft: 0.01 })
    board.box(paints.metal, [0.03, h + 0.03, 0.03], [(side * w) / 2, -h / 2 - 0.015, 0.045], { color: brass, soft: 0.01 })
    for (const end of [-1, 1]) {
      board.ball(paints.metal, [0.034, 0.034, 0.02], [side * (width - rail) / 2, end * (slope - rail) / 2, 0.07], { color: '#e3bd76', detail: 10 })
    }
  }
  kit.add(board, [0, middle, 0], [-tilt, 0, 0])
  const root = kit.build(0)
  const { map, write } = clockFace(w / h)
  const face = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map, roughness: 0.9 }))
  face.receiveShadow = true
  face.rotation.x = -tilt
  face.position.set(0, middle + 0.034 * Math.sin(tilt), 0.034 * Math.cos(tilt))
  return { root: root.add(face), write }
}

/** A bright line around the chosen tile, `grow` outside of its edge. */
export function buildSelection(isCorner: boolean, grow = 0.03): Mesh {
  const [w, d] = [(isCorner ? TILE_DEPTH : 1) / 2 + grow, TILE_DEPTH / 2 + grow]
  const outline = (inset: number, radius: number) => {
    const [x, y] = [w - inset, d - inset]
    const path = new Path()
    path.absarc(x - radius, y - radius, radius, 0, Math.PI / 2, false)
    path.absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI, false)
    path.absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5, false)
    path.absarc(x - radius, -y + radius, radius, Math.PI * 1.5, Math.PI * 2, false)
    return path
  }
  const ring = new Shape(outline(0, 0.1).getPoints(2))
  ring.holes.push(outline(0.065, 0.06))
  return new Mesh(cutSheet(ring, 0.05, { bevel: 0.012, curve: 2 }), new MeshBasicMaterial({ color: '#ffd257' }))
}

// ---------- Dice ----------

export const DIE_SIZE = 0.58
export const DIE_ROUNDING = DIE_SIZE * 0.17

export type DieModel = Mesh<BufferGeometry, MeshStandardMaterial>

/** Both share one material, and with it one sheet of faces. */
export function buildDice(): DieModel[] {
  const material = new MeshStandardMaterial({ ...diceFaces(), metalness: 1, bumpScale: 3 })
  return [0, 1].map(() => {
    const shape = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 2, DIE_ROUNDING)
    const { uv } = shape.attributes
    // Sides in three's order: right, left, top, bottom, front, back.
    const values = [3, 4, 1, 6, 2, 5]
    for (let i = 0; i < uv.count; i++) {
      const value = values[Math.floor((i / uv.count) * 6)]
      const [x, y] = [uv.getX(i), uv.getY(i)].map((at) => BLEED + at * (1 - 2 * BLEED))
      uv.setXY(i, (value - 1 + x) / 6, y)
    }
    const die = new Mesh(shape, material)
    die.castShadow = die.receiveShadow = true
    return die
  })
}

export function dressDice([{ material }]: DieModel[], set: DiceSet): void {
  const sets = Object.keys(DICE_LOOKS)
  // One sheet of colors, and one for everything else.
  for (const sheet of [material.map!, material.bumpMap!]) sheet.offset.y = 1 - (sets.indexOf(set) + 1) / sets.length
}

/** Little clouds in a circle, thrown up by a house that has just been set down. */
export function buildDust(): Mesh {
  const puffs = Array.from({ length: 11 }, (_, i) => {
    const [angle, size] = [(i / 11) * Math.PI * 2, 0.06 + (i % 3) * 0.014]
    return new SphereGeometry(size, 10, 7).translate(Math.cos(angle) * 0.34, size * 0.7, Math.sin(angle) * 0.34)
  })
  return new Mesh(mergeGeometries(puffs), new MeshStandardMaterial({ color: '#dcc394', roughness: 1, transparent: true }))
}

/** Lets such a cloud spread and fade. `since` goes from 0 to 1, when it is gone. */
export function puff(dust: Mesh, since: number, reach: number): void {
  const spread = (0.5 + 0.8 * Math.sqrt(since)) * reach
  dust.visible = since < 1
  dust.scale.set(spread, 1 - since * 0.8, spread)
  ;(dust.material as Material).opacity = 1 - since * since
}

/** A flat picture lying just above the ground, and only there: beyond the edge of a turntable, nothing of it is seen. */
export function buildDecal(map: Texture, color: string, opacity: number, width: number): Mesh {
  const material = new MeshBasicMaterial({
    ...{ map, color, opacity, transparent: true, depthWrite: false },
    // As usual, times how much has been drawn in that place already.
    ...{ blending: CustomBlending, premultipliedAlpha: true, blendSrc: DstAlphaFactor, blendDst: OneMinusSrcAlphaFactor },
    ...{ blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor },
  })
  return new Mesh(new PlaneGeometry(width, width).rotateX(-Math.PI / 2), material)
}

/** Under everything that moves about: it shows where on the ground that is. */
export function groundShadow(contact: ReturnType<typeof softSpot>, width: number): Mesh {
  const shadow = buildDecal(contact, '#2b1a0c', 0.6, width)
  shadow.position.y = 0.008
  shadow.renderOrder = 1
  return shadow
}
