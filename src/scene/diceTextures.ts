import type { Texture } from 'three'
import type { DiceSet } from '../engine/types'
import { DICE_LOOKS } from './print'
import { brush, canvas, fill, picture, randomFrom, relief, type Painter, type Surface } from './textures'

// The faces of the four sets of dice. What tells them apart is what they are made of, not how much they shine:
// none of them is smoother than a glazed cup.

const CELL = 256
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

/** Each on a field from -50 to 50, whose outer third bends over the rounded edges. */
const FACES: Record<DiceSet, (g: Painter, value: number, ink: Ink, isRelief: boolean) => void> = {
  /** Bare ivory, with the faint lines that it has grown, and pips of ink. The one is large, red and has a wreath of petals. */
  CREAM(g, value, ink) {
    const isOne = value === 1
    const random = randomFrom(17 + value)
    flood(g, ink('#f1e3c3', 205, 222))
    // They cross each other in long bows, and nobody could feel them.
    for (let line = 0; line < 46; line++) {
      const [x, lean] = [(line % 23) * 6.4 - 76 + random() * 3, line < 23 ? 34 : -34]
      g.strokeStyle = ink('rgb(176 134 74 / 0.17)', 205, 230)
      g.lineWidth = 0.5 + random() * 1.1
      g.stroke(new Path2D(`M${x - lean / 2 + 6} -60Q${x + lean} 0 ${x + lean / 2 + 6} 60`))
    }
    for (const at of pipsOf(value, 23.5)) disc(g, at, isOne ? 14 : 9.6, ink(isOne ? '#a8301f' : '#2b1d14', 40, 215))
    if (!isOne) return
    circle(g, MIDDLE, 18.4, 1.1, ink('#a8301f', 150, 222))
    around(g, 14, () => {
      g.lineWidth = 1.3
      g.strokeStyle = ink('#a8301f', 150, 222)
      g.stroke(new Path2D('M-3.8-20.4C-4.6-25-2.2-28 0-29.4C2.2-28 4.6-25 3.8-20.4'))
    })
  },

  /** White porcelain painted with cobalt, a meander along the edges, under an old glaze that has crazed. */
  CERAMIC(g, value, ink, isRelief) {
    flood(g, ink('#eef1ea', 200, 98))
    craze(g, 41 + value, ink('rgb(104 112 98 / 0.42)', 176, 150))
    if (!isRelief) {
      around(g, 4, () => {
        brush(g, new Path2D('M-56-47.5H56'), 1.9)
        brush(g, new Path2D('M-36.5-36.5H36.5'), 1)
        for (let x = -30; x <= 30; x += 10) brush(g, new Path2D(`M${x - 4}-38.9V-44.4H${x + 3.4}V-40.8H${x - 0.6}V-42.6`), 1.1)
        brush(g, new Path2D('M-46-41.7L-41.7-46L-37.4-41.7L-41.7-37.4z'), 1.1)
      })
    }
    if (value > 1) {
      for (const at of pipsOf(value, 21)) {
        disc(g, at, 9.4, ink('rgb(74 118 184 / 0.4)', 170, 98))
        disc(g, at, 8, ink('#1d4790', 150, 98))
      }
      return
    }
    around(g, 10, () => {
      const petal = 'M0-6C-6.4-11-5.6-19 0-23C5.6-19 6.4-11 0-6z'
      fill(g, petal, ink('#9db8dc', 175, 98))
      if (!isRelief) brush(g, new Path2D(petal), 1.3)
    })
    disc(g, MIDDLE, 7.4, ink('#1d4790', 150, 98))
  },

  /** Rosewood with nothing but a thin coat of lacquer, a hair of gold let into each side, and pips of bone. */
  WOOD(g, value, ink) {
    const random = randomFrom(97 + value)
    const [dark, light] = [ink('rgb(30 13 5 / 0.5)', 180, 172), ink('rgb(150 90 50 / 0.42)', 193, 146)]
    const gold = ink('#c79a4c', 206, 122, 200)
    flood(g, ink('#5b3019', 190, 152))
    // Long fibres, which part around the heart of the trunk.
    const heart = random() * 50 - 25
    for (let line = -19; line <= 19; line++) {
      const y = heart + line * 3.6 + random() * 1.6
      const bulge = (line < 0 ? -7 : 7) / (1 + Math.abs(line) * 0.45)
      g.strokeStyle = line % 3 ? dark : light
      g.lineWidth = 0.5 + random() * 1.6
      g.stroke(new Path2D(`M-60 ${y}C-30 ${y} -24 ${y + bulge} 0 ${y + bulge}S30 ${y} 60 ${y - 2 + random() * 4}`))
    }
    // And the pores between them.
    g.strokeStyle = ink('rgb(22 6 3 / 0.7)', 168, 184)
    g.lineWidth = 0.7
    for (let pore = 0; pore < 60; pore++) {
      const [x, y] = [random() * 116 - 58, random() * 116 - 58]
      g.stroke(new Path2D(`M${x} ${y}h${2 + random() * 5}`))
    }
    g.strokeStyle = gold
    g.lineWidth = 1.1
    g.strokeRect(-39.5, -39.5, 79, 79)
    for (const at of pipsOf(value, 22.5)) {
      disc(g, at, value === 1 ? 14 : 9.6, gold)
      disc(g, at, value === 1 ? 13 : 8.7, ink('#ecdcb4', 214, 150))
    }
    if (value === 1) circle(g, MIDDLE, 18.4, 1, gold)
  },

  /** Deep vermilion lacquer, coat upon coat, in a thin frame of bronze. The pips are gilded; the one is a bronze drum. */
  DRAGON(g, value, ink, isRelief) {
    const random = randomFrom(211 + value)
    const [bronze, gilt, red] = [ink('#a97a3a', 216, 118, 215), ink('#d8a94e', 208, 108, 205), ink('#560e08', 150, 146)]
    flood(g, ink('#7b150c', 190, 138))
    // Where it has been rubbed down, the coats below come through.
    for (let spot = 0; spot < 26; spot++) {
      const [x, y, reach] = [random() * 120 - 60, random() * 120 - 60, 9 + random() * 17]
      const coat = g.createRadialGradient(x, y, 0, x, y, reach)
      const [inner, rim] = spot % 3 ? ['rgb(58 8 5 / 0.24)', 'rgb(58 8 5 / 0)'] : ['rgb(140 40 22 / 0.24)', 'rgb(140 40 22 / 0)']
      coat.addColorStop(0, isRelief ? 'rgb(186 146 0 / 0.5)' : inner)
      coat.addColorStop(1, isRelief ? 'rgb(186 146 0 / 0)' : rim)
      disc(g, [x, y], reach, coat)
    }
    g.strokeStyle = bronze
    g.lineWidth = 2.2
    g.strokeRect(-41.5, -41.5, 83, 83)
    if (value === 1) return drum(g, 29, gilt, red)
    for (const at of pipsOf(value, 21.5)) {
      disc(g, at, 9.8, red)
      disc(g, at, 8.8, gilt)
    }
  },
}

/** The hairline cracks of an old glaze: a net of crooked squares, some of them open. */
function craze(g: Painter, seed: number, ink: string): void {
  const random = randomFrom(seed)
  const [count, step] = [8, 16]
  const knots = Array.from({ length: count * count }, (_, i): Spot => [((i % count) + random() * 0.8 - 0.4 - 3.5) * step, (Math.floor(i / count) + random() * 0.8 - 0.4 - 3.5) * step])
  g.strokeStyle = ink
  for (const [i, [x, y]] of knots.entries()) {
    for (const next of [(i + 1) % count ? knots[i + 1] : undefined, knots[i + count]]) {
      if (!next || random() < 0.16) continue
      const [mx, my] = [(x + next[0]) / 2 + random() * 5 - 2.5, (y + next[1]) / 2 + random() * 5 - 2.5]
      g.lineWidth = 0.35 + random() * 0.35
      g.stroke(new Path2D(`M${x} ${y}Q${mx} ${my} ${next[0]} ${next[1]}`))
    }
  }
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
