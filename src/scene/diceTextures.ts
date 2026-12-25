import type { Texture } from 'three'
import type { DiceSet } from '../engine/types'
import { DICE_LOOKS } from './print'
import { brush, canvas, fill, picture, printText, randomFrom, relief, roundRect, type Painter, type Surface } from './textures'

// The faces of the four sets of dice, and what a throw of them leaves on the table and above it.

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

  /** White porcelain under a clear glaze, painted with cobalt: a meander along the edges. */
  CERAMIC(g, value, ink, isRelief) {
    flood(g, ink('#f4f7f4', 200, 40))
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
        disc(g, at, 9.4, ink('rgb(74 118 184 / 0.4)', 170, 40))
        disc(g, at, 8, ink('#1d4790', 150, 40))
      }
      return
    }
    around(g, 10, () => {
      const petal = 'M0-6C-6.4-11-5.6-19 0-23C5.6-19 6.4-11 0-6z'
      fill(g, petal, ink('#9db8dc', 175, 40))
      if (!isRelief) brush(g, new Path2D(petal), 1.3)
    })
    disc(g, MIDDLE, 7.4, ink('#1d4790', 150, 40))
  },

  /** Lacquered rosewood, its edges inlaid with gold. */
  WOOD(g, value, ink) {
    const random = randomFrom(97 + value)
    const [dark, light] = [ink('rgb(38 11 5 / 0.62)', 165, 120), ink('rgb(168 84 44 / 0.4)', 198, 84)]
    const gold = ink('#e2b358', 232, 74, 225)
    flood(g, ink('#6b2817', 190, 88))
    // Long fibres, which part around the heart of the trunk.
    const heart = random() * 50 - 25
    for (let line = -13; line <= 13; line++) {
      const y = heart + line * 4.6 + random() * 1.8
      const bulge = (line < 0 ? -7 : 7) / (1 + Math.abs(line) * 0.55)
      g.strokeStyle = line % 3 ? dark : light
      g.lineWidth = 0.7 + random() * 1.7
      g.stroke(new Path2D(`M-60 ${y}C-30 ${y} -24 ${y + bulge} 0 ${y + bulge}S30 ${y} 60 ${y - 2 + random() * 4}`))
    }
    g.strokeStyle = gold
    g.lineWidth = 16
    g.strokeRect(-52, -52, 104, 104)
    g.lineWidth = 1.2
    g.strokeRect(-39.5, -39.5, 79, 79)
    for (const at of pipsOf(value, 22.5)) {
      disc(g, at, value === 1 ? 14.8 : 10, gold)
      disc(g, at, value === 1 ? 13 : 8.6, ink('#f7e7bd', 236, 70))
    }
    if (value === 1) circle(g, MIDDLE, 19, 1.3, gold)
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
  /** Ripples of jade. */
  CERAMIC: ring((g) => {
    for (const [reach, width, alpha] of [[117, 11, 1], [86, 9, 0.8], [57, 7, 0.55]]) {
      circle(g, MIDDLE, reach - width * 1.4, width * 1.6, `rgb(22 142 122 / ${alpha * 0.22})`)
      circle(g, MIDDLE, reach, width, `rgb(16 122 106 / ${alpha})`)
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
  /** A wave with its crest. */
  DOUBLE: ring((g) => {
    circle(g, MIDDLE, 120, 6, '#fff6da')
    circle(g, MIDDLE, 111, 7, '#e5a93a')
    circle(g, MIDDLE, 100, 3, 'rgb(255 246 218 / 0.8)')
  }),
})

/** The tag that comes up above the dice. `write` puts the outcome of a throw on it. */
export function sumTag(): { map: Texture; write: (dice: readonly [number, number]) => void } {
  const [width, height] = [512, 128]
  const sheet = canvas(width, height, () => {})
  const map = picture(sheet)
  const write = ([a, b]: readonly [number, number]) => {
    const g = sheet.getContext('2d')!
    g.clearRect(0, 0, width, height)
    const [text, wide] = a === b ? [`${a + b} · ĐỔ ĐÔI!`, 420] : [`${a + b}`, 150]
    const [x, y] = [(width - wide) / 2, 8]
    roundRect(g, x, y, wide, height - 2 * y, 26)
    g.fillStyle = '#5b3417'
    g.fill()
    roundRect(g, x + 5, y + 5, wide - 10, height - 2 * y - 10, 22)
    g.fillStyle = '#fffaf0'
    g.fill()
    g.strokeStyle = '#c89b54'
    g.lineWidth = 4
    roundRect(g, x + 13, y + 13, wide - 26, height - 2 * y - 26, 15)
    g.stroke()
    // The marks above the capitals need room, too.
    printText(g, text, [width / 2, height / 2 + 9], [wide - 44, 120], { largest: a === b ? 56 : 74, color: a === b ? '#a8321f' : '#2f2018' })
    map.needsUpdate = true
  }
  return { map, write }
}
