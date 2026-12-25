import type { Texture } from 'three'
import type { DiceSet } from '../engine/types'
import { DICE_LOOKS, DICE_SHAPES } from './print'
import { brush, canvas, fill, picture, randomFrom, relief, type Painter, type Surface } from './textures'

// The faces of the four sets of dice, and what a throw of them leaves on the table.

const CELL = 384
/** Around each face, as a share of its cell. Without it, neighbors would show as hairlines along the edges of a die. */
export const BLEED = 0.05

/** Picks the color for one sheet; and height, roughness and metal, from 0 to 255, for the other. */
type Ink = (color: string, height: number, rough: number, metal?: number) => string
type Spot = readonly [x: number, y: number]

const MIDDLE: Spot = [0, 0]
const PIPS: Record<number, readonly Spot[]> = {
  1: [MIDDLE],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], MIDDLE, [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], MIDDLE, [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
}
const pipsOf = (value: number, reach: number) => PIPS[value].map(([x, y]): Spot => [x * reach, y * reach])

function disc(g: Painter, [x, y]: Spot, radius: number, ink: string | CanvasGradient): void {
  g.fillStyle = ink
  g.beginPath()
  g.arc(x, y, radius, 0, 7)
  g.fill()
}

function circle(g: Painter, [x, y]: Spot, radius: number, width: number, ink: string): void {
  g.strokeStyle = ink
  g.lineWidth = width
  g.beginPath()
  g.arc(x, y, radius, 0, 7)
  g.stroke()
}

/** The same thing `count` times around the middle. */
function around(g: Painter, count: number, work: (i: number) => void): void {
  for (let i = 0; i < count; i++) {
    g.save()
    g.rotate((i * 2 * Math.PI) / count)
    work(i)
    g.restore()
  }
}

function flood(g: Painter, ink: string): void {
  g.fillStyle = ink
  g.fillRect(-60, -60, 120, 120)
}

/** A drop of cobalt from a full brush: never quite round, and darkest where it dried last, along its rim. */
function blot(g: Painter, [x, y]: Spot, radius: number, random: () => number, ink: Ink): void {
  const [first, second] = [random() * 7, random() * 7]
  const shape = (size: number) => {
    const path = new Path2D()
    for (let i = 0; i < 40; i++) {
      const turn = (i / 40) * 2 * Math.PI
      const reach = size * (1 + 0.035 * Math.sin(2 * turn + first) + 0.022 * Math.sin(3 * turn + second))
      path.lineTo(x + Math.cos(turn) * reach, y + Math.sin(turn) * reach)
    }
    return path
  }
  g.fillStyle = ink('rgb(74 118 184 / 0.35)', 180, 40)
  g.fill(shape(radius * 1.14))
  const pool = g.createRadialGradient(x - radius * 0.25, y - radius * 0.3, radius * 0.1, x, y, radius)
  pool.addColorStop(0, ink('#3465b3', 158, 40))
  pool.addColorStop(0.6, ink('#1f4b99', 154, 40))
  pool.addColorStop(1, ink('#12336f', 150, 40))
  g.fillStyle = pool
  g.fill(shape(radius))
}

/** Thin pieces of shell in the hues that shells have, none of them strong. How they shift is up to `DiceShine`. */
const SHELL = ['#efe8d6', '#dde6d8', '#eedcd0', '#e6e9dd', '#ecdfbf'] as const

/** Fills `shape` with a piece of shell: cut from `hue`, with the lines in which it once grew. */
function inlay(g: Painter, shape: Path2D, hue: number, random: () => number, ink: Ink): void {
  // Half a metal, and nothing else on a die is: that is how `DiceShine` knows it.
  const shell = (color: string) => ink(color, 232, 52, 88)
  g.save()
  g.clip(shape)
  flood(g, shell(SHELL[hue % SHELL.length]))
  const [x, y] = [random() * 60 - 30, 70 + random() * 30]
  for (let line = 0; line < 34; line++) {
    g.globalAlpha = 0.25 + random() * 0.4
    circle(g, [x, y], 24 + line * 4 + random() * 2, 0.8 + random() * 1.6, shell(SHELL[Math.floor(random() * SHELL.length)]))
  }
  g.restore()
}

/** A round piece of shell in a ring of brass. Large flat ones are rare, so a part of it is a second piece. */
function shellPip(g: Painter, at: Spot, radius: number, random: () => number, ink: Ink): void {
  disc(g, at, radius * 1.16, ink('#c9973f', 236, 78, 225))
  disc(g, at, radius * 1.03, ink('#2a0d06', 150, 130))
  g.save()
  g.translate(...at)
  g.rotate(random() * 7)
  const [whole, part, cut] = [new Path2D(), new Path2D(), 0.25 + random() * 0.6]
  whole.arc(0, 0, radius, 0, 7)
  part.arc(0, 0, radius, cut, Math.PI - cut)
  part.closePath()
  const hue = Math.floor(random() * SHELL.length)
  inlay(g, whole, hue, random, ink)
  inlay(g, part, hue + 1, random, ink)
  g.strokeStyle = ink('rgb(96 70 48 / 0.7)', 200, 90, 88)
  g.lineWidth = 0.45
  g.stroke(part)
  g.restore()
}

/** Each on a field from -50 to 50, whose outer third bends over the rounded edges. */
const FACES: Record<DiceSet, (g: Painter, value: number, ink: Ink, isRelief: boolean) => void> = {
  /** Matte ivory with pips of ink. The one is large, red and has a thin wreath of petals. */
  CREAM(g, value, ink) {
    const isOne = value === 1
    flood(g, ink('#fbf1d9', 205, 158))
    for (const at of pipsOf(value, 23.5)) disc(g, at, isOne ? 14 : 9.6, ink(isOne ? '#c1301f' : '#231812', 40, 150))
    if (!isOne) return
    circle(g, MIDDLE, 18.4, 1.1, ink('#c1301f', 150, 158))
    around(g, 14, () => {
      g.lineWidth = 1.3
      g.strokeStyle = ink('#c1301f', 150, 158)
      g.stroke(new Path2D('M-3.8-20.4C-4.6-25-2.2-28 0-29.4C2.2-28 4.6-25 3.8-20.4'))
    })
  },

  /** Painted by hand under the glaze of Bát Tràng: a white panel with drawn-in corners, left free in a ground of cobalt. */
  CERAMIC(g, value, ink, isRelief) {
    const random = randomFrom(211 + value * 7)
    const [white, line] = [ink('#f2f5f1', 200, 40), ink('#1d4790', 186, 40)]
    flood(g, ink('#1e4480', 186, 40))
    if (!isRelief) {
      // The strokes of a wide brush, one beside the other.
      g.lineCap = 'round'
      for (let i = 0; i < 150; i++) {
        const [along, off] = [random() * 110 - 55, 36 + random() * 16]
        g.save()
        g.rotate((Math.floor(random() * 4) * Math.PI) / 2)
        g.strokeStyle = random() < 0.55 ? 'rgb(12 32 78 / 0.3)' : 'rgb(92 138 200 / 0.24)'
        g.lineWidth = 1 + random() * 3
        g.stroke(new Path2D(`M${along} ${off}q9 ${random() * 2 - 1} ${14 + random() * 14} ${random() * 2 - 1}`))
        g.restore()
      }
    }
    // White shows through as a twig along each edge and a blossom around each corner. Every face has its share of them,
    // up to the edge itself, and as both halves of a twig point outwards, neighbors always fit.
    around(g, 4, () => {
      fill(g, 'M-29-49.6Q0-48.9 29-49.6V-52H-29z', white)
      fill(g, 'M-2.4-50C-2.6-46.4-1.2-44.6 0-43C1.2-44.6 2.6-46.4 2.4-50z', white)
      for (const side of [-1, 1]) {
        for (const [i, x] of [4.6, 10.4, 16.2, 22].entries()) {
          g.save()
          g.scale(side, 1)
          g.translate(x + random() * 0.5, -49.4)
          g.rotate(0.62 + random() * 0.16)
          fill(g, `M0 0C-2.7 2.2-2.6 5.4 0 ${8.8 - i * 0.5}C2.6 5.4 2.7 2.2 0 0z`, white)
          g.restore()
        }
      }
      for (const [x, y, turn] of [[48.6, 48.6, 2.356], [50, 47.4, Math.PI], [47.4, 50, Math.PI / 2]] as const) {
        g.save()
        g.translate(x, y)
        g.rotate(turn - Math.PI)
        fill(g, 'M0-1C-4.6-3.4-4.2-10 0-11.4C4.2-10 4.6-3.4 0-1z', white)
        brush(g, new Path2D('M0-3V-7.4'), 0.5)
        g.restore()
      }
    })
    const glaze = g.createRadialGradient(0, 0, 12, 0, 0, 46)
    glaze.addColorStop(0, ink('#fbfaf3', 200, 40))
    glaze.addColorStop(1, ink('#dfe8ea', 200, 40))
    g.fillStyle = glaze
    g.fill(new Path2D(DICE_SHAPES.panel))
    if (!isRelief) {
      // Old glaze has a net of fine cracks.
      g.strokeStyle = 'rgb(120 108 84 / 0.2)'
      g.lineWidth = 0.35
      for (let i = 0; i < 9; i++) {
        let [x, y, turn] = [random() * 60 - 30, random() * 60 - 30, random() * 7]
        const crack = new Path2D(`M${x} ${y}`)
        for (let k = 0; k < 5; k++) {
          turn += random() - 0.5
          x = Math.max(-34, Math.min(34, x + Math.cos(turn) * 7))
          y = Math.max(-34, Math.min(34, y + Math.sin(turn) * 7))
          crack.lineTo(x, y)
        }
        g.stroke(crack)
      }
      g.save()
      g.scale(0.925, 0.925)
      brush(g, new Path2D(DICE_SHAPES.panel), 0.9)
      g.restore()
    }
    if (value > 1) {
      for (const at of pipsOf(value, 19.4)) blot(g, at, 8.5, random, ink)
      return
    }
    // A lotus from above, the color drawn from the tips of the petals inwards.
    for (const [far, shift] of [[29, 0], [20, 0.5]] as const) {
      around(g, 8, () => {
        g.rotate((shift * Math.PI) / 4)
        const petal = new Path2D(`M0-5C${-far * 0.42} ${-far * 0.42} ${-far * 0.34} ${-far * 0.82} 0 ${-far}C${far * 0.34} ${-far * 0.82} ${far * 0.42} ${-far * 0.42} 0-5z`)
        const wash = g.createLinearGradient(0, -5, 0, -far)
        wash.addColorStop(0.1, ink('#f6f7f1', 196, 40))
        wash.addColorStop(0.6, ink('#a9c1e2', 188, 40))
        wash.addColorStop(1, ink('#3767b2', 178, 40))
        g.fillStyle = wash
        g.fill(petal)
        if (isRelief) return
        brush(g, petal, 1.05)
        for (const lean of [-1, 0, 1]) brush(g, new Path2D(`M${lean * 1.4} ${-far * 0.44}Q${lean * far * 0.12} ${-far * 0.62} ${lean * far * 0.07} ${-far * 0.8}`), 0.4)
      })
    }
    blot(g, MIDDLE, 7.4, random, ink)
    around(g, 6, () => disc(g, [0, -4], 0.85, white))
    disc(g, MIDDLE, 0.95, white)
    circle(g, MIDDLE, 7.4, 0.6, line)
  },

  /** A box of polished rosewood: inlaid with mother-of-pearl, and its corners shod with brass. */
  WOOD(g, value, ink) {
    const random = randomFrom(97 + value)
    const brass = ink('#d3a24c', 236, 78, 225)
    flood(g, ink('#5b1e12', 190, 62))
    // Long fibres, which part around the heart of the trunk, and pores between them.
    const heart = random() * 44 - 22
    for (let line = -26; line <= 26; line++) {
      const y = heart + line * 2.5 + random() * 1.4
      const bulge = (line < 0 ? -8 : 8) / (1 + Math.abs(line) * 0.3)
      g.strokeStyle = line % 3 ? ink(`rgb(30 7 4 / ${0.3 + random() * 0.4})`, 180, 78) : ink(`rgb(172 78 40 / ${0.25 + random() * 0.3})`, 194, 58)
      g.lineWidth = 0.4 + random() * 1.3
      g.stroke(new Path2D(`M-60 ${y}C-30 ${y} -24 ${y + bulge} 0 ${y + bulge}S30 ${y} 60 ${y - 1.5 + random() * 3}`))
    }
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = ink('rgb(24 6 3 / 0.5)', 172, 96)
      g.lineWidth = 0.4
      g.stroke(new Path2D(`M${random() * 110 - 55} ${random() * 110 - 55}h${2 + random() * 5}`))
    }
    around(g, 4, () => {
      g.strokeStyle = brass
      g.lineWidth = 0.95
      g.stroke(new Path2D('M-34-37.6H34'))
      // Lozenges of shell on the edge itself, folded over it: the other half is on the next face.
      for (const x of [-20, -10, 0, 10, 20]) {
        const lozenge = `M${x - 4.4}-50L${x}-52.6L${x + 4.4}-50L${x}-47.4z`
        g.strokeStyle = ink('#2a0d06', 150, 130)
        g.lineWidth = 1
        g.stroke(new Path2D(lozenge))
        inlay(g, new Path2D(lozenge), Math.abs(x / 10) * 2, random, ink)
      }
    })
    // Cut like a cloud, as on an old chest, and engraved along the rim.
    around(g, 4, () => {
      g.translate(9, 9)
      g.scale(0.82, 0.82)
      const cap = 'M60 24H50C47 24 45.4 26.6 43 28.4C39.4 27.8 35 30 33.4 33.4C30 35 27.8 39.4 28.4 43C26.6 45.4 24 47 24 50V60H60z'
      g.strokeStyle = ink('rgb(24 6 3 / 0.75)', 160, 120)
      g.lineWidth = 1.5
      g.stroke(new Path2D(cap))
      const worn = g.createLinearGradient(30, 30, 54, 54)
      worn.addColorStop(0, ink('#a87a30', 236, 92, 225))
      worn.addColorStop(0.5, ink('#e2ba68', 240, 66, 230))
      worn.addColorStop(1, ink('#c08f3e', 240, 82, 225))
      g.fillStyle = worn
      g.fill(new Path2D(cap))
      g.save()
      g.translate(4.6, 4.6)
      g.scale(0.96, 0.96)
      g.strokeStyle = ink('rgb(92 56 16 / 0.8)', 205, 110, 200)
      g.lineWidth = 0.8
      g.stroke(new Path2D(cap))
      g.restore()
    })
    if (value > 1) {
      for (const at of pipsOf(value, 20)) shellPip(g, at, 8.7, random, ink)
      return
    }
    // An apricot blossom, the flower of the southern New Year: a piece of shell for each petal.
    around(g, 5, () => fill(g, 'M0 8L-4.4 17.5C-3 21-1.6 23 0 25.6C1.6 23 3 21 4.4 17.5z', brass))
    around(g, 5, (i) => {
      const petal = new Path2D(DICE_SHAPES.petal)
      g.strokeStyle = brass
      g.lineWidth = 2
      g.stroke(petal)
      inlay(g, petal, i, random, ink)
      // The burin of the engraver.
      g.strokeStyle = ink('rgb(110 78 48 / 0.65)', 205, 90, 88)
      g.lineWidth = 0.5
      for (const lean of [-1, 0, 1]) g.stroke(new Path2D(`M${lean * 1.6}-9Q${lean * 4.6}-14 ${lean * 5}-19`))
    })
    around(g, 10, () => {
      g.strokeStyle = brass
      g.lineWidth = 0.7
      g.stroke(new Path2D('M0-3V-8.4'))
      disc(g, [0, -8.8], 1, brass)
    })
    disc(g, MIDDLE, 3.8, brass)
  },

  /** Old gold covered with the scales of a dragon, corners of vermilion, pips of ruby, and a bronze drum for the one. */
  DRAGON(g, value, ink) {
    const [gold, red] = [ink('#f7da8e', 242, 62, 230), ink('#b01f16', 130, 66)]
    flood(g, ink('#a5661f', 90, 120, 150))
    // Every row lies on the one below it.
    for (let row = 9; row >= -9; row--) {
      for (let i = -5; i <= 5; i++) {
        const [x, y] = [(i + (row % 2 ? 0.5 : 0)) * 12.4, row * 6.4]
        const scale = g.createRadialGradient(x, y + 2.4, 0, x, y + 1, 7.6)
        scale.addColorStop(0, ink('#ffd98a', 196, 70, 170))
        scale.addColorStop(0.7, ink('#e3a848', 160, 86, 165))
        scale.addColorStop(1, ink('#94591b', 84, 124, 150))
        disc(g, [x, y], 7.4, scale)
      }
    }
    around(g, 4, () => {
      disc(g, [52, 52], 23.4, gold)
      disc(g, [52, 52], 21.4, red)
    })
    if (value > 1) {
      for (const at of pipsOf(value, 22)) {
        const [x, y] = at
        disc(g, at, 10.8, ink('#6b4614', 90, 120, 200))
        disc(g, at, 10, gold)
        const ruby = g.createRadialGradient(x - 2.6, y - 3, 0.6, x, y, 7.8)
        ruby.addColorStop(0, ink('#ff9a80', 236, 26))
        ruby.addColorStop(0.3, ink('#dc2a22', 232, 26))
        ruby.addColorStop(1, ink('#7c0b12', 190, 26))
        disc(g, at, 7.8, ruby)
      }
      return
    }
    drum(g, 34, gold, red)
  },
}

/** The top of a bronze drum: the sun in the middle, and bands of dots and teeth around it. */
function drum(g: Painter, radius: number, metal: string, ground: string): void {
  g.save()
  g.scale(radius / 34, radius / 34)
  disc(g, MIDDLE, 34, metal)
  disc(g, MIDDLE, 32, ground)
  around(g, 24, () => fill(g, 'M-3.2-31.2L0-25.8L3.2-31.2z', metal))
  circle(g, MIDDLE, 24.6, 1.7, metal)
  around(g, 16, () => disc(g, [0, -21], 1.7, metal))
  circle(g, MIDDLE, 17.6, 1.4, metal)
  around(g, 12, () => fill(g, 'M-2.8-5L0-16.4L2.8-5z', metal))
  disc(g, MIDDLE, 6.6, metal)
  disc(g, MIDDLE, 2.6, ground)
  g.restore()
}

/** Six faces in a row, 1 to 6, and one row per set. */
export function diceFaces(): Surface & { metalnessMap: Texture } {
  const sets = Object.keys(DICE_LOOKS) as DiceSet[]
  const sheet = (isRelief: boolean) =>
    canvas(6 * CELL, sets.length * CELL, (g) => {
      const ink: Ink = (color, height, rough, metal = 0) => (isRelief ? `rgb(${height} ${rough} ${metal})` : color)
      for (const [row, set] of sets.entries()) {
        for (let value = 1; value <= 6; value++) {
          g.save()
          g.beginPath()
          g.rect((value - 1) * CELL, row * CELL, CELL, CELL)
          g.clip()
          g.translate((value - 0.5) * CELL, (row + 0.5) * CELL)
          g.scale((CELL / 100) * (1 - 2 * BLEED), (CELL / 100) * (1 - 2 * BLEED))
          FACES[set](g, value, ink, isRelief)
          g.restore()
        }
      }
    })
  const [map, numbers] = [picture(sheet(false)), relief(sheet(true))]
  for (const texture of [map, numbers]) texture.repeat.y = 1 / sets.length
  return { map, bumpMap: numbers, roughnessMap: numbers, metalnessMap: numbers }
}

/** A stroke of a dry brush from the left to the right, in white: whole where it begins, and single hairs at its end. */
export const bristles = (): Texture =>
  picture(
    canvas(256, 64, (g) => {
      const random = randomFrom(53)
      g.lineCap = 'round'
      for (let i = 0; i < 64; i++) {
        // Those in the middle of the brush hold their ink the longest.
        const y = 6 + random() * 52
        const [from, to] = [6 + random() * 14, 70 + random() * 110 + (1 - Math.abs(y - 32) / 26) * 66]
        g.strokeStyle = `rgb(255 255 255 / ${0.25 + random() * 0.45})`
        g.lineWidth = 1 + random() * 4
        g.stroke(new Path2D(`M${from} ${y}Q${(from + to) / 2} ${y + random() * 5 - 2.5} ${to} ${y + random() * 3 - 1.5}`))
      }
    }),
  )

const RING_SIZE = 256
const ring = (paint: (g: Painter) => void, sharpness = 1): Texture =>
  picture(
    canvas(RING_SIZE * sharpness, RING_SIZE * sharpness, (g) => {
      g.scale(sharpness, sharpness)
      g.translate(RING_SIZE / 2, RING_SIZE / 2)
      paint(g)
    }),
  )

/** What spreads on the ground around a die that has just hit it, and around both of a double. */
export const ringMarks = () => ({
  /** Fine dust. */
  CREAM: ring((g) => {
    const random = randomFrom(31)
    for (const [width, alpha] of [[52, 0.16], [34, 0.24], [16, 0.3]]) circle(g, MIDDLE, 96, width, `rgb(248 236 208 / ${alpha})`)
    for (let i = 0; i < 700; i++) {
      const [angle, reach] = [random() * 7, 96 + (random() + random() - 1) * 30]
      disc(g, [Math.cos(angle) * reach, Math.sin(angle) * reach], 1.5 + random() * 6, `rgb(251 242 220 / ${0.1 + random() * 0.32})`)
    }
  }),
  /** Ripples of cobalt and jade. */
  CERAMIC: ring((g) => {
    for (const [reach, width, alpha] of [[117, 11, 1], [86, 9, 0.8], [57, 7, 0.55]]) {
      circle(g, MIDDLE, reach - width * 1.4, width * 1.6, `rgb(22 142 122 / ${alpha * 0.22})`)
      // Cobalt on the outside, jade within.
      circle(g, MIDDLE, reach, width, reach > 100 ? `rgb(38 104 178 / ${alpha})` : `rgb(16 122 106 / ${alpha})`)
      circle(g, MIDDLE, reach - width * 0.85, width * 0.7, `rgb(240 255 250 / ${alpha})`)
    }
  }),
  /** The bands of a bronze drum. */
  DRAGON: ring((g) => {
    const [gold, red] = ['#f0c65c', '#b3231a']
    circle(g, MIDDLE, 121, 6, gold)
    circle(g, MIDDLE, 106, 16, 'rgb(179 35 26 / 0.8)')
    around(g, 36, () => fill(g, 'M-8-116L0-100L8-116z', gold))
    circle(g, MIDDLE, 95, 4, gold)
    around(g, 28, () => disc(g, [0, -84], 4, gold))
    circle(g, MIDDLE, 73, 3.5, red)
    around(g, 14, () => fill(g, 'M-7-46L0-68L7-46z', 'rgb(240 198 92 / 0.75)'))
  }),
  /** The whole top of such a drum in old bronze, with the Lạc birds flying around the sun. */
  DRUM: ring((g) => {
    const [bronze, ground] = ['#d9a950', '#6f4a22']
    disc(g, MIDDLE, 124, bronze)
    disc(g, MIDDLE, 119, ground)
    around(g, 48, () => fill(g, 'M-5-118L0-109L5-118z', bronze))
    circle(g, MIDDLE, 107, 1.8, bronze)
    around(g, 10, () => fill(g, 'M-25-90L-10-95C-8-99-3-99-1-95L6-105L11-93L25-99L18-91L26-85L6-86C-1-82-8-85-11-90z', bronze))
    circle(g, MIDDLE, 78, 1.8, bronze)
    drum(g, 75, bronze, ground)
  }, 2),
  /** White, for the ink of each set: a thin line with a fainter one behind it. */
  IMPACT: ring((g) => {
    circle(g, MIDDLE, 122, 4, '#ffffff')
    circle(g, MIDDLE, 111, 2, 'rgb(255 255 255 / 0.5)')
  }, 2),
  /** Warm gold that turns to red on its way out. */
  GLOW: ring((g) => {
    const light = g.createRadialGradient(0, 0, 0, 0, 0, 127)
    for (const [at, color] of [[0, '255 214 110 / 0.95'], [0.42, '255 190 74 / 0.85'], [0.62, '240 112 42 / 0.55'], [0.82, '206 44 26 / 0.2'], [1, '190 30 20 / 0']] as const) light.addColorStop(at, `rgb(${color})`)
    disc(g, MIDDLE, 127, light)
  }),
  /** Soft rays of it, long ones and short ones. */
  RAYS: ring((g) => {
    const light = g.createRadialGradient(0, 0, 24, 0, 0, 126)
    for (const [at, color] of [[0, '255 236 170 / 0'], [0.3, '255 226 140 / 0.9'], [0.65, '255 200 96 / 0.35'], [1, '255 176 60 / 0']] as const) light.addColorStop(at, `rgb(${color})`)
    around(g, 18, (i) => {
      // The light shrinks with the ray, so that short ones fade out as well.
      if (i % 2) g.scale(0.6, 0.72)
      g.fillStyle = light
      // Three on top of each other make a soft edge.
      for (const share of [1, 0.62, 0.3]) g.fill(new Path2D(`M-3 -20L${-10 * share} -126L${10 * share} -126L3 -20z`))
    })
  }, 2),
  /** A wave with its crest. */
  DOUBLE: ring((g) => {
    circle(g, MIDDLE, 120, 6, '#fff6da')
    circle(g, MIDDLE, 111, 7, '#e5a93a')
    circle(g, MIDDLE, 100, 3, 'rgb(255 246 218 / 0.8)')
  }),
})
