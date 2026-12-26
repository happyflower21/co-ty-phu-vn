import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import { BOARD } from '../engine/boardData'
import type { Tile } from '../engine/types'
import { atMost } from './assetLoader'
import { BANDS, BOARD_YAW, CELL, CELL_SIZE, spotOf, TILE_DEPTH } from './layout'
import { DECK_INK, GROUP_INK, money, TOKEN_INK, type Arena, type Face } from './print'
import { HOANG_SA, MAINLAND, onMap, TRUONG_SA, type LonLat } from './vietnam'

// Every picture in the scene is painted here, on canvases, when the table is set up.

export type Painter = CanvasRenderingContext2D
type RGB = readonly [r: number, g: number, b: number]

const FONT = '"Be Vietnam Pro", sans-serif'
const INK = '#2f2018'
const INK_SOFT = '#67503d'
const PAPER = '#fbf4e2'
const TILE_PAPER = '#fffdf7'
const BRICK = '#a8321f'

/** Canvas text silently falls back to another font unless the web font is there first. */
export async function loadFonts(): Promise<void> {
  // The font comes in one file per script, picked by the letters asked for.
  const letters = BOARD.map((tile) => tile.name).join('') + 'CỜ TỶ PHÚ VIỆT NAM XUẤT PHÁT THẾ CHẤP'
  // The heaviest one is for the sum of the dice, which is gone again before a file could get here.
  const fonts = ['500', '700', '800'].map((weight) => document.fonts.load(`${weight} 32px ${FONT}`, letters))
  await atMost(Promise.all([...fonts, document.fonts.load(`900 32px ${FONT}`, '0')]))
}

// ---------- Canvas helpers ----------

export function canvas(width: number, height: number, paint: (g: Painter) => void): HTMLCanvasElement {
  const sheet = document.createElement('canvas')
  sheet.width = Math.round(width)
  sheet.height = Math.round(height)
  paint(sheet.getContext('2d')!)
  return sheet
}

/** Colors, as opposed to `relief`. */
export function picture(sheet: HTMLCanvasElement): Texture {
  const texture = new CanvasTexture(sheet)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Numbers rather than colors: height in the red channel, roughness in the green one, metal in the blue one. */
export function relief(sheet: HTMLCanvasElement): Texture {
  const texture = new CanvasTexture(sheet)
  texture.anisotropy = 4
  return texture
}

function repeating(texture: Texture): Texture {
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}

const rgb = (hex: string): RGB => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as unknown as RGB

/** Always the same "random" numbers, so that the board looks the same on every visit. */
export function randomFrom(seed: number): () => number {
  return () => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  }
}

/** Smooth hills between 0 and 1 over the unit square, which repeat without a seam. */
function hills(seed: number, columns: number, rows: number): (u: number, v: number) => number {
  const random = randomFrom(seed)
  const heights = Float32Array.from({ length: columns * rows }, random)
  return (u, v) => {
    const [x, y] = [u * columns, v * rows]
    const [x0, y0] = [Math.floor(x), Math.floor(y)]
    const [fx, fy] = [x - x0, y - y0]
    const [sx, sy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)]
    const [left, right] = [x0 % columns, (x0 + 1) % columns]
    const [top, bottom] = [(y0 % rows) * columns, ((y0 + 1) % rows) * columns]
    const upper = heights[top + left] + (heights[top + right] - heights[top + left]) * sx
    const lower = heights[bottom + left] + (heights[bottom + right] - heights[bottom + left]) * sx
    return upper + (lower - upper) * sy
  }
}

/** Spread into a material. The last two share one texture. */
export type Surface = Record<'map' | 'bumpMap' | 'roughnessMap', Texture>

/** A seamless material, painted twice: in colors, and as numbers for `relief`. */
function painted(width: number, height: number, paint: (g: Painter, isRelief: boolean) => void): Surface {
  const both = repeating(relief(canvas(width, height, (g) => paint(g, true))))
  return { map: repeating(picture(canvas(width, height, (g) => paint(g, false)))), bumpMap: both, roughnessMap: both }
}

/** For shapes whose texture coordinates are units: one picture covers this many of them. */
function spanning(surface: Surface, width: number, height: number): Surface {
  for (const texture of Object.values(surface)) texture.repeat.set(1 / width, 1 / height)
  return surface
}

interface Dot {
  /** 0: dark color, 1: light color. */
  light: number
  height: number
  rough: number
}

/** A seamless material, dot by dot. */
function surface(size: number, dark: string, light: string, sample: (u: number, v: number, out: Dot) => void): Surface {
  const [low, high] = [rgb(dark), rgb(light)]
  const [colors, numbers] = [new ImageData(size, size), new ImageData(size, size)]
  const dot: Dot = { light: 0, height: 0, rough: 0 }
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i += 4) {
      sample(x / size, y / size, dot)
      const mix = Math.min(Math.max(dot.light, 0), 1)
      for (let c = 0; c < 3; c++) colors.data[i + c] = low[c] + (high[c] - low[c]) * mix
      numbers.data[i] = dot.height * 255
      numbers.data[i + 1] = dot.rough * 255
      colors.data[i + 3] = numbers.data[i + 3] = 255
    }
  }
  const both = repeating(relief(canvas(size, size, (g) => g.putImageData(numbers, 0, 0))))
  return {
    map: repeating(picture(canvas(size, size, (g) => g.putImageData(colors, 0, 0)))),
    bumpMap: both,
    roughnessMap: both,
  }
}

// ---------- Materials ----------

/** Matte oak with the grain along u. */
export function oak(): Surface {
  const [bend, year, fibre, pore] = [hills(3, 3, 4), hills(5, 2, 10), hills(7, 10, 230), hills(11, 26, 256)]
  return surface(512, '#8a5c37', '#d6a96f', (u, v, out) => {
    const flow = v + (bend(u, v) - 0.5) * 0.1
    const ring = 0.5 + 0.5 * Math.sin((flow * 9 + year(u, v) * 1.7) * Math.PI * 2)
    const thread = fibre(u, v)
    const gap = Math.max(pore(u, v) - 0.76, 0) * 4
    out.light = 0.66 - ring * 0.26 + (thread - 0.5) * 0.36 - gap * 0.22
    out.height = 0.62 + thread * 0.25 - ring * 0.12 - gap * 0.5
    out.rough = 0.62 + thread * 0.2 + gap * 0.15
  })
}

/** Ochre limewash of the old quarter: brushed on by hand, faded in blotches, streaked by rain. */
export function limewash(): Surface {
  const [blotch, cloud, brush, grit, rain] = [hills(17, 4, 4), hills(19, 11, 9), hills(23, 90, 26), hills(29, 200, 200), hills(31, 30, 2)]
  return surface(512, '#b98a4a', '#fff1cf', (u, v, out) => {
    const streak = Math.max(rain(u, v) - 0.72, 0) * 1.3
    out.light = 0.72 + (blotch(u, v) - 0.5) * 0.34 + (cloud(u, v) - 0.5) * 0.24 + (brush(u, v) - 0.5) * 0.14 - streak * 0.5
    out.height = 0.45 + grit(u, v) * 0.35 + brush(u, v) * 0.2
    out.rough = 0.86 + grit(u, v) * 0.1
  })
}

/** River and sea: low waves that run diagonally and never repeat visibly. */
export function water(): Surface {
  const [swell, chop, ripple] = [hills(37, 5, 6), hills(41, 13, 17), hills(43, 34, 40)]
  return surface(512, '#3f8f8c', '#9fd3c8', (u, v, out) => {
    const bend = swell(u, v) * 0.9
    const wave = 0.5 + 0.5 * Math.sin((u * 3 + v * 7 + bend) * Math.PI * 2)
    const height = wave * 0.3 + swell(u, v) * 0.25 + chop(u, v) * 0.3 + ripple(u, v) * 0.15
    out.light = 0.28 + height * 0.5
    out.height = height
    out.rough = 0.3 + chop(u, v) * 0.16
  })
}

/** Fired clay tiles, scale by scale, the upper rows overlapping the lower ones. Up is up the roof. */
export function roofTiles(isPale = false): Surface {
  const [size, count] = [512, 8]
  const step = size / count
  return painted(size, size, (g, isRelief) => {
    g.fillStyle = isRelief ? 'rgb(20 220 0)' : isPale ? '#7d7d7d' : '#6d2b1b'
    g.fillRect(0, 0, size, size)
    for (let row = count; row >= -1; row--) {
      for (let column = -1; column <= count; column++) {
        const x = (column + (row & 1 ? 0.5 : 0)) * step
        const y = row * step
        const random = randomFrom(1 + ((row + count) % count) * 97 + ((column + count) % count) * 31)
        random()
        const [tone, warmth] = [random(), random()]
        const scale = new Path2D()
        scale.moveTo(x + 2, y - step * 0.2)
        scale.lineTo(x + 2, y + step * 0.75)
        scale.bezierCurveTo(x + 2, y + step * 1.12, x + step * 0.3, y + step * 1.34, x + step / 2, y + step * 1.36)
        scale.bezierCurveTo(x + step * 0.7, y + step * 1.34, x + step - 2, y + step * 1.12, x + step - 2, y + step * 0.75)
        scale.lineTo(x + step - 2, y - step * 0.2)
        const slope = g.createLinearGradient(0, y + step * 0.2, 0, y + step * 1.36)
        if (isRelief) {
          slope.addColorStop(0, 'rgb(70 225 0)')
          slope.addColorStop(1, 'rgb(235 200 0)')
        } else {
          const lightness = (isPale ? 84 : 38) + tone * 9
          const [hue, saturation] = [11 + warmth * 7, isPale ? 0 : 52 + tone * 12]
          slope.addColorStop(0, `hsl(${hue} ${saturation}% ${lightness - 12}%)`)
          slope.addColorStop(0.5, `hsl(${hue} ${saturation}% ${lightness}%)`)
          slope.addColorStop(1, `hsl(${hue + 4} ${saturation}% ${lightness + 9}%)`)
        }
        g.fillStyle = slope
        g.fill(scale)
        g.lineWidth = isRelief ? 3 : 2.5
        g.strokeStyle = isRelief ? 'rgb(30 230 0)' : isPale ? '#6e6e6e' : '#5d2315'
        g.stroke(scale)
      }
    }
  })
}

/** The outside of one coin in a stack, to be tinted: a bright edge, and the dark line below it. */
export const coinEdges = (): Texture =>
  repeating(
    picture(
      canvas(4, 32, (g) => {
        const edge = g.createLinearGradient(0, 0, 0, 32)
        for (const [at, color] of [[0, '#ffffff'], [0.7, '#d9d0c0'], [0.76, '#5d4a30'], [1, '#4a3a24']] as const) edge.addColorStop(at, color)
        g.fillStyle = edge
        g.fillRect(0, 0, 4, 32)
      }),
    ),
  )

/** Fibres of uncoated card. Lies on the tiles on a second set of coordinates, next to their print. */
export function paperGrain(): Texture {
  const [fibre, speck] = [hills(47, 60, 24), hills(53, 128, 128)]
  const { map, bumpMap } = surface(256, '#000000', '#ffffff', (u, v, out) => {
    out.light = 0
    out.height = 0.5 + (fibre(u, v) - 0.5) * 0.5 + (speck(u, v) - 0.5) * 0.4
    out.rough = 0.86 + speck(u, v) * 0.1
  })
  map.dispose()
  bumpMap.channel = 1
  return bumpMap
}

// ---------- Printing ----------

/** The largest type that fits the text into the box, together with its line breaks. */
function fitText(g: Painter, text: string, width: number, height: number, largest: number, weight = 800) {
  const words = text.split(' ')
  for (let size = largest; ; size *= 0.96) {
    g.font = `${weight} ${size}px ${FONT}`
    const lines: string[] = []
    for (const word of words) {
      const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word
      if (lines.length > 0 && g.measureText(longer).width <= width) lines[lines.length - 1] = longer
      else lines.push(word)
    }
    const isFitting = lines.length * size * 1.14 <= height && lines.every((line) => g.measureText(line).width <= width)
    if (isFitting || size < 6) return { size, lines }
  }
}

export function printText(
  g: Painter,
  text: string,
  [x, y]: readonly [x: number, y: number],
  [width, height]: readonly [width: number, height: number],
  { largest = 22, weight = 800, color = INK } = {},
): void {
  const { size, lines } = fitText(g, text, width, height, largest, weight)
  g.fillStyle = color
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (const [i, line] of lines.entries()) g.fillText(line, x, y + (i - (lines.length - 1) / 2) * size * 1.14)
}

export function roundRect(g: Painter, x: number, y: number, w: number, h: number, radius: number): void {
  g.beginPath()
  g.roundRect(x, y, w, h, radius)
}

/** Ink never lands exactly on its outline in offset printing, which is half of its charm. */
function printBlock(g: Painter, [x, y, w, h]: readonly [number, number, number, number], radius: number, color: string): void {
  roundRect(g, x + 0.5, y + 0.6, w, h, radius)
  g.fillStyle = color
  g.fill()
  // A printer's screen of dots makes the lower part of the ink look deeper.
  g.save()
  g.clip()
  g.fillStyle = 'rgb(47 32 24 / 0.2)'
  for (let row = 0; row * 2.4 < h; row++) {
    const reach = row * 2.4 / h
    if (reach < 0.35) continue
    for (let column = 0; column * 2.4 < w + 2.4; column++) {
      g.beginPath()
      g.arc(x + column * 2.4 + (row % 2) * 1.2, y + row * 2.4, 0.25 + reach * 0.75, 0, 7)
      g.fill()
    }
  }
  g.restore()
  roundRect(g, x, y, w, h, radius)
  g.strokeStyle = INK
  g.lineWidth = 1
  g.stroke()
}

type Icon = (g: Painter) => void

export const fill = (g: Painter, path: string, color: string) => {
  g.fillStyle = color
  g.fill(new Path2D(path))
}

/** Drawn on a field of 100 by 100. */
const ICONS = {
  train(g) {
    fill(g, 'M34 78L16 98h9l19-20zM66 78l18 20h-9L56 78zM27 86h46v4H27zM20 94h60v4H20z', INK_SOFT)
    fill(g, 'M32 8h36c9 0 14 6 14 15v44c0 8-5 13-13 13H31c-8 0-13-5-13-13V23c0-9 5-15 14-15z', BRICK)
    fill(g, 'M18 56h64v10H18z', '#f0dcae')
    fill(g, 'M31 18h38c4 0 6 2 6 6v18H25V24c0-4 2-6 6-6z', '#b9dbe0')
    fill(g, 'M48.5 18h3v24h-3z', BRICK)
    fill(g, 'M31 73a4.5 4.5 0 1 0 .1 0zM69 73a4.5 4.5 0 1 0 .1 0z', '#ffe9b0')
  },
  plane(g) {
    g.translate(50, 50)
    g.rotate(0.62)
    g.translate(-50, -50)
    fill(g, 'M50 2c4 0 7 8 7 16v18l38 23v9L57 57v20l13 10v7l-20-6-20 6v-7l13-10V57L5 68v-9l38-23V18c0-8 3-16 7-16z', '#1f4f86')
    fill(g, 'M50 8c2 0 3 5 3 10h-6c0-5 1-10 3-10z', '#cfe8e5')
  },
  bulb(g) {
    fill(g, 'M50 6c18 0 31 13 31 30 0 11-6 19-12 26-3 4-4 7-4 11H35c0-4-1-7-4-11-6-7-12-15-12-26C19 19 32 6 50 6z', '#efb92f')
    fill(g, 'M36 77h28v6H36zM38 86h24v6H38zM43 95h14l-3 4h-8z', INK_SOFT)
    g.strokeStyle = INK
    g.lineWidth = 3.5
    g.stroke(new Path2D('M42 72V50l-7-9 8 4 7-7 7 7 8-4-7 9v22'))
    g.strokeStyle = '#fff6d8'
    g.lineWidth = 5
    g.lineCap = 'round'
    g.stroke(new Path2D('M29 34c0-9 6-16 14-18'))
  },
  drop(g) {
    fill(g, 'M44 6c11 20 28 34 28 56a28 28 0 0 1-56 0C16 40 33 26 44 6z', '#3b83b5')
    g.lineCap = 'round'
    g.strokeStyle = '#e4f3f5'
    g.lineWidth = 5
    g.stroke(new Path2D('M27 61c0 9 5 15 13 17'))
    // Signal waves next to the drop: this company also sells telephone lines.
    g.strokeStyle = BRICK
    g.lineWidth = 5.5
    g.stroke(new Path2D('M72 24c7 5 11 12 12 21M66 36c4 3 6 7 7 12M78 12c11 8 17 19 18 32'))
  },
  notes(g) {
    g.save()
    g.translate(50, 50)
    for (const [turn, color] of [[-0.28, '#7fa58a'], [0.02, '#9cbd9c']] as const) {
      g.save()
      g.rotate(turn)
      roundRect(g, -42, -23, 84, 46, 4)
      g.fillStyle = color
      g.fill()
      g.strokeStyle = '#3c6a4c'
      g.lineWidth = 3
      g.stroke()
      g.restore()
    }
    g.rotate(0.02)
    fill(g, 'M0-15a15 15 0 1 0 .1 0z', '#f5ecd2')
    printText(g, '₫', [0, 1], [30, 30], { largest: 24, color: '#2d5a3d' })
    g.restore()
  },
  gem(g) {
    fill(g, 'M26 18h48l18 24-42 46L8 42z', '#5aa0c4')
    fill(g, 'M26 18l10 24H8zM74 18l18 24H64z', '#a8d2de')
    fill(g, 'M36 42h28L50 88z', '#86bfd3')
    fill(g, 'M26 18h48L64 42H36z', '#e2f1f2')
    g.strokeStyle = INK
    g.lineWidth = 3
    g.lineJoin = 'round'
    g.stroke(new Path2D('M26 18h48l18 24-42 46L8 42z'))
  },
  question(g) {
    fill(g, 'M50 2l9 15 16-8 1 18 18 1-8 16 15 9-15 9 8 16-18 1-1 18-16-8-9 15-9-15-16 8-1-18-18-1 8-16-15-9 15-9-8-16 18-1 1-18 16 8z', '#f0b13c')
    printText(g, '?', [53, 58], [80, 90], { largest: 74, color: '#7d2415' })
    printText(g, '?', [50, 55], [80, 90], { largest: 74, color: BRICK })
  },
  coin(g) {
    fill(g, 'M50 6a44 44 0 1 0 .1 0z', '#8a6325')
    fill(g, 'M48 5a43 43 0 1 0 .1 0z', '#d9ac4e')
    g.strokeStyle = '#8a6325'
    g.lineWidth = 3
    g.beginPath()
    g.arc(48, 48, 36, 0, 7)
    g.stroke()
    fill(g, 'M36 36h24v24H36z', PAPER)
    g.strokeRect(36, 36, 24, 24)
    // Four strokes around the hole, where the characters of an old coin would be.
    g.lineWidth = 5
    g.lineCap = 'round'
    g.stroke(new Path2D('M41 22h14M48 17v11M41 72h14M44 78h8M22 42v12M27 48h-9M70 43h8M74 48v7'))
  },
} satisfies Record<string, Icon>

function iconOf(tile: Tile, index: number): Icon | null {
  switch (tile.kind) {
    case 'STATION':
      return tile.name.startsWith('Ga') ? ICONS.train : ICONS.plane
    case 'UTILITY':
      return index === 12 ? ICONS.bulb : ICONS.drop
    case 'TAX':
      return index === 4 ? ICONS.notes : ICONS.gem
    case 'CHANCE':
      return ICONS.question
    case 'FORTUNE':
      return ICONS.coin
    default:
      return null
  }
}

/** The drawing on a tile that has no color, for the panels. */
export function tilePicture(index: number): string {
  const size = 320
  const paint = (g: Painter) => {
    g.scale(size / 100, size / 100)
    iconOf(BOARD[index], index)?.(g)
  }
  return (tilePictures[index] ??= canvas(size, size, paint).toDataURL())
}
/** The panels ask for the same one on every render. */
const tilePictures: Record<number, string> = {}

/** The tag with the rent on it: easy to read whatever its owner's color is, and different for every state. */
const TAGS: Record<Face['state'], readonly [paper: string, ink: string]> = {
  OPEN: [TILE_PAPER, '#1f130c'],
  FESTIVAL: ['#ffd969', '#7d1f12'],
  BLACKOUT: ['#33302e', '#f3ead9'],
  MORTGAGED: ['#c9c0b2', '#4d443b'],
}

/** Printed on a card of 100 by 160, the way its reader sees it. */
function printSideTile(g: Painter, index: number, face?: Face): void {
  const tile = BOARD[index]
  const bandOf = (name: keyof typeof BANDS) => {
    const [from, to] = BANDS[name].map((depth) => (spotOf(index).inner === -1 ? depth : TILE_DEPTH - depth) * 100)
    return { top: Math.min(from, to), middle: (from + to) / 2, height: Math.abs(to - from) }
  }
  const [price, group, name, site] = [bandOf('price'), bandOf('group'), bandOf('name'), bandOf('site')]

  if (face) {
    const { tileTint, primary } = TOKEN_INK[face.owner]
    g.fillStyle = tileTint
    g.fillRect(0, 0, 100, 160)
    g.fillStyle = primary
    g.fillRect(0, price.top, 100, price.height)
    g.strokeStyle = primary
    g.lineWidth = 7.5
    roundRect(g, 3.75, 3.75, 92.5, 152.5, 5)
    g.stroke()
    const [paper, ink] = TAGS[face.state]
    roundRect(g, 8, price.middle - 15.5, 84, 32, 6)
    g.fillStyle = paper
    g.fill()
    printText(g, face.rent, [50, price.middle + 1.5], [79, 38], { largest: 31, color: ink })
  }
  if (tile.kind === 'STREET') printBlock(g, [7, group.top + 0.5, 86, group.height - 1], 3.5, GROUP_INK[tile.group])
  // As large as it goes: on a phone, a tile is not even as wide as a fingertip.
  printText(g, tile.name, [50, name.middle], [face ? 84 : 95, name.height - 1], { largest: 28 })

  const [amount, color] =
    'price' in tile ? [money(tile.price), INK] : tile.kind === 'TAX' ? [`-${money(tile.amount)}`, BRICK] : ['Rút thẻ', INK_SOFT]
  if (!face) printText(g, amount, [50, price.middle + 1], [86, 40], { largest: 'price' in tile || tile.kind === 'TAX' ? 32 : 20, color })

  const icon = iconOf(tile, index)
  if (icon) {
    g.save()
    g.translate(28, site.middle - 23)
    g.scale(0.44, 0.44)
    icon(g)
    g.restore()
  } else if (!face) {
    // An empty plot, staked out.
    g.setLineDash([5, 4])
    g.strokeStyle = 'rgb(140 108 72 / 0.6)'
    g.lineWidth = 1.4
    roundRect(g, 11, site.middle - 20, 78, 38, 4)
    g.stroke()
    g.setLineDash([])
  }
  if (face?.state === 'MORTGAGED') printStamp(g, [50, site.middle])
}

/** The pawnbroker's stamp, which leaves out some dots where the rubber did not quite touch the card. */
function printStamp(g: Painter, [x, y]: readonly [number, number]): void {
  g.save()
  g.translate(x, y)
  g.rotate(-0.13)
  g.strokeStyle = BRICK
  g.lineWidth = 3
  roundRect(g, -41, -14.5, 82, 29, 5)
  g.fillStyle = 'rgb(255 253 247 / 0.72)'
  g.fill()
  g.stroke()
  printText(g, 'THẾ CHẤP', [0, 1], [74, 26], { largest: 19, color: BRICK })
  const random = randomFrom(71)
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgb(255 253 247 / ${0.3 + random() * 0.5})`
    g.beginPath()
    g.arc((random() - 0.5) * 82, (random() - 0.5) * 30, 0.2 + random() * 0.6, 0, 7)
    g.fill()
  }
  g.restore()
}

/** Printed on a card of 160 by 160 whose text runs along the diagonal: level, once the board is turned. */
function printCorner(g: Painter, index: number): void {
  if (index === 10) {
    const slabs = (joint: string, size: number) => {
      g.save()
      g.clip()
      g.strokeStyle = joint
      g.lineWidth = 1.4
      for (let y = 0; y < 160; y += size) {
        g.stroke(new Path2D(`M0 ${y}h160`))
        for (let x = (y / size) % 2 ? size / 2 : 0; x < 160; x += size) g.stroke(new Path2D(`M${x} ${y}v${size}`))
      }
      g.restore()
    }
    // A paved path along the two outer edges, and the floor of the cell at the inner corner.
    roundRect(g, 3, 3, 154, 154, 5)
    g.fillStyle = '#e9dfc9'
    g.fill()
    slabs('#d3c5a7', 16)
    const [middle, size] = [CELL[0] * 100 * Math.SQRT1_2, CELL_SIZE * 100]
    roundRect(g, 80 + middle - size / 2, 80 - middle - size / 2, size, size, 4)
    g.fillStyle = '#8b7a68'
    g.fill()
    slabs('#75644f', 13)
    g.strokeStyle = INK
    g.lineWidth = 1.5
    g.stroke()
    // Along the lower path, like the names of the tiles next to it. The last of them may have a hotel, which hides
    // the end of the path.
    printText(g, 'THĂM TÙ', [60, 136], [104, 34], { largest: 24 })
  }
  g.translate(80, 80)
  g.rotate(BOARD_YAW)
  switch (index) {
    case 0:
      printText(g, 'XUẤT PHÁT', [0, 21], [150, 30], { largest: 24, color: BRICK })
      printText(g, 'Nhận 300k', [0, 47], [110, 24], { largest: 18, weight: 700 })
      fill(g, 'M-30 76l20-14v8H28v12h-38v8z', BRICK)
      break
    case 10:
      // Not in the middle: the bars in front would hide it.
      printText(g, 'TRONG TÙ', [CELL[0] * 100, -24], [84, 18], { largest: 17, color: '#f7ecd2' })
      break
    case 20:
      printText(g, 'ĐỖ XE', [0, 24], [150, 30], { largest: 26, color: '#1f4f86' })
      printText(g, 'MIỄN PHÍ', [0, 53], [106, 26], { largest: 20, color: '#1f4f86' })
      break
    case 30:
      printText(g, 'VÀO TÙ', [0, 26], [150, 34], { largest: 29, color: BRICK })
      fill(g, 'M-26 60l20-13v8H26v11H-6v8z', INK)
      break
  }
}

export interface PrintedTiles {
  map: Texture
  /** Where a tile is on the sheet, as fractions: left, bottom, width, height. */
  uvOf: (index: number) => readonly [u: number, v: number, width: number, height: number]
}

/** All 40 tiles on one sheet, nine side tiles to a row and the corners at the end. */
export function printedTiles(pixelsPerTile: number): PrintedTiles {
  const [columns, rows] = [9, 5 * TILE_DEPTH]
  const place = (index: number) => {
    const [side, step] = [Math.floor(index / 10), index % 10]
    return step === 0
      ? { x: side * TILE_DEPTH, y: 4 * TILE_DEPTH, width: TILE_DEPTH }
      : { x: step - 1, y: side * TILE_DEPTH, width: 1 }
  }
  const scale = pixelsPerTile / 100
  const sheet = canvas(columns * pixelsPerTile, rows * pixelsPerTile, (g) => {
    g.scale(scale, scale)
    g.fillStyle = TILE_PAPER
    g.fillRect(0, 0, columns * 100, rows * 100)
    for (const index of BOARD.keys()) {
      const { x, y, width } = place(index)
      g.save()
      g.translate(x * 100, y * 100)
      // A hint of age towards the edges, then the thin line that frames every printed tile.
      const age = g.createRadialGradient(width * 50, 80, 30, width * 50, 80, 115)
      age.addColorStop(0, 'rgb(214 187 134 / 0)')
      age.addColorStop(1, 'rgb(214 187 134 / 0.16)')
      g.fillStyle = age
      g.fillRect(0, 0, width * 100, 160)
      g.save()
      if (width === 1) printSideTile(g, index)
      else printCorner(g, index)
      g.restore()
      roundRect(g, 2.4, 2.4, width * 100 - 4.8, 155.2, 6)
      g.strokeStyle = 'rgb(103 80 61 / 0.75)'
      g.lineWidth = 0.9
      g.stroke()
      g.restore()
    }
  })
  return {
    map: picture(sheet),
    uvOf: (index) => {
      const { x, y, width } = place(index)
      return [x / columns, 1 - (y + TILE_DEPTH) / rows, width / columns, TILE_DEPTH / rows]
    },
  }
}

/** One tile, printed anew for its owner. */
export function printedFace(index: number, face: Face, pixelsPerTile: number): Texture {
  return picture(
    canvas(pixelsPerTile, pixelsPerTile * TILE_DEPTH, (g) => {
      g.scale(pixelsPerTile / 100, pixelsPerTile / 100)
      printSideTile(g, index, face)
    }),
  )
}

/** The sea in the middle, `units` wide: shallow water along the coasts, painted waves, and names. */
export function paintedSea(units: number, pixelsPerUnit: number): Surface {
  const size = units * pixelsPerUnit
  const trace = (g: Painter, line: readonly LonLat[]) => {
    g.beginPath()
    for (const point of line) {
      const { x, z } = onMap(point)
      g.lineTo(x, z)
    }
    g.closePath()
  }
  const isles = [...HOANG_SA, ...TRUONG_SA]
  /** In units, with the middle as origin, turned so that north is at the far corner. */
  const chart = (g: Painter) => {
    g.scale(pixelsPerUnit, pixelsPerUnit)
    g.translate(units / 2, units / 2)
    g.rotate(BOARD_YAW)
  }
  const waves = (g: Painter, color: (strength: number) => string) => {
    const random = randomFrom(61)
    g.lineCap = 'round'
    for (let i = 0; i < 420; i++) {
      const [x, z, length] = [(random() - 0.5) * 12.6, (random() - 0.5) * 12.6, 0.16 + random() * 0.24]
      g.strokeStyle = color(random())
      g.lineWidth = 0.022 + random() * 0.018
      g.beginPath()
      g.moveTo(x - length, z)
      g.quadraticCurveTo(x - length / 2, z - 0.1, x, z)
      g.quadraticCurveTo(x + length / 2, z + 0.1, x + length, z)
      g.stroke()
    }
  }
  const map = canvas(size, size, (g) => {
    g.save()
    chart(g)
    const depth = g.createRadialGradient(-0.6, -0.2, 1, 0.6, 0.4, 7.4)
    depth.addColorStop(0, '#93cdc2')
    depth.addColorStop(0.55, '#74b8b0')
    depth.addColorStop(1, '#57a19f')
    g.fillStyle = depth
    g.fillRect(-7, -7, 14, 14)
    // Shallows: ever narrower and paler bands around every coast.
    for (const [width, alpha] of [[1.15, 0.16], [0.78, 0.2], [0.46, 0.28], [0.22, 0.42]]) {
      g.strokeStyle = g.fillStyle = `rgb(222 240 222 / ${alpha})`
      g.lineWidth = width
      g.lineJoin = 'round'
      trace(g, MAINLAND)
      g.stroke()
      for (const [lon, lat, islet] of isles) {
        const { x, z } = onMap([lon, lat])
        g.beginPath()
        g.arc(x, z, islet * 0.8 + width * 0.32, 0, 7)
        g.fill()
      }
    }
    waves(g, (strength) => `rgb(236 249 240 / ${0.16 + strength * 0.3})`)
    g.restore()

    // Lettering in pixels: browsers round font sizes, which shows at a size of a third of a unit.
    g.translate(size / 2, size / 2)
    g.rotate(BOARD_YAW)
    const label = (text: string, x: number, z: number, height: number, spacing = 0) => {
      g.font = `800 ${height * pixelsPerUnit}px ${FONT}`
      g.letterSpacing = `${spacing * pixelsPerUnit}px`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineJoin = 'round'
      g.lineWidth = 0.1 * pixelsPerUnit
      g.strokeStyle = 'rgb(233 246 234 / 0.85)'
      g.strokeText(text, x * pixelsPerUnit, z * pixelsPerUnit)
      g.fillStyle = '#123f4a'
      g.fillText(text, x * pixelsPerUnit, z * pixelsPerUnit)
    }
    label('Hoàng Sa', 1.3, 0.46, 0.34)
    label('Trường Sa', 0.32, 3.52, 0.34)
    label('Biển Đông', 3.5, 1.1, 0.46, 0.04)
  })
  const both = relief(
    canvas(size / 2, size / 2, (g) => {
      g.fillStyle = 'rgb(90 95 0)'
      g.fillRect(0, 0, size, size)
      g.scale(0.5, 0.5)
      chart(g)
      waves(g, (strength) => `rgb(${150 + strength * 90} 70 0)`)
    }),
  )
  return { map: picture(map), bumpMap: both, roughnessMap: both }
}

/** The slate of the match clock. `write` changes what it says; the label goes above the time. */
export function clockFace(aspect: number): { map: Texture; write: (text: string, isEnding: boolean, label?: string) => void } {
  const [width, height] = [1024, Math.round(1024 / aspect)]
  // Wiped many times, always from side to side.
  const slate = canvas(width, height, (g) => {
    g.fillStyle = '#2f3336'
    g.fillRect(0, 0, width, height)
    const random = randomFrom(83)
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgb(${i % 3 ? '214 218 214' : '12 14 16'} / ${0.012 + random() * 0.03})`
      g.fillRect(random() * width - 200, random() * height, 160 + random() * 500, 1 + random() * 5)
    }
  })
  const sheet = canvas(width, height, () => {})
  const map = picture(sheet)
  const write = (text: string, isEnding: boolean, label = '') => {
    const g = sheet.getContext('2d')!
    g.drawImage(slate, 0, 0)
    // Always at least two digits for the minutes; a very long game needs three.
    const signs = [...text.padStart(5, '0')]
    // Every digit has a place of its own, so that nothing shifts from second to second.
    const widthOf = (sign: string) => (sign === ':' ? 0.36 : 0.68)
    const total = signs.reduce((sum, sign) => sum + widthOf(sign), 0)
    const strip = label ? height * 0.24 : 0
    const size = Math.min((width - 90) / total, (height - strip) * 0.98)
    if (label) {
      g.letterSpacing = '14px'
      printText(g, label, [width / 2 + 7, strip * 0.72], [width - 90, strip], { largest: 74, color: '#e6bd72' })
      g.letterSpacing = '0px'
    }
    g.font = `800 ${size}px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    g.fillStyle = isEnding ? '#f4743b' : '#f8eed6'
    let x = (width - total * size) / 2
    for (const sign of signs) {
      const step = widthOf(sign) * size
      g.fillText(sign, x + step / 2, (height + strip) / 2 + size * 0.36)
      x += step
    }
    map.needsUpdate = true
  }
  return { map, write }
}

/** The engraved brass plate on each side of the frame. */
export function namePlate(): Surface {
  const [width, height] = [1024, 116]
  const paint = (g: Painter, plate: string, groove: string) => {
    g.fillStyle = plate
    g.fillRect(0, 0, width, height)
    g.strokeStyle = groove
    g.lineWidth = 5
    roundRect(g, 13, 13, width - 26, height - 26, 16)
    g.stroke()
    g.letterSpacing = '9px'
    printText(g, 'CỜ TỶ PHÚ VIỆT NAM', [width / 2 + 4, height / 2 + 4], [width - 130, 80], { largest: 66, color: groove })
    g.letterSpacing = '0px'
    for (const x of [44, width - 44]) {
      g.beginPath()
      g.arc(x, height / 2, 9, 0, 7)
      g.fill()
    }
  }
  const both = relief(canvas(width, height, (g) => paint(g, 'rgb(230 80 0)', 'rgb(40 200 0)')))
  return { map: picture(canvas(width, height, (g) => paint(g, '#d9b067', '#3d2410'))), bumpMap: both, roughnessMap: both }
}

/** Backs of the two decks, cut like a woodblock print. */
export function cardBack(deck: 'CHANCE' | 'FORTUNE'): Texture {
  const [width, height] = [600, 400]
  const [title, icon] = deck === 'CHANCE' ? (['CƠ HỘI', ICONS.question] as const) : (['KHÍ VẬN', ICONS.coin] as const)
  return picture(
    canvas(width, height, (g) => {
      g.fillStyle = PAPER
      g.fillRect(0, 0, width, height)
      roundRect(g, 20, 20, width - 40, height - 40, 22)
      g.fillStyle = DECK_INK[deck]
      g.fill()
      g.strokeStyle = PAPER
      g.lineWidth = 5
      roundRect(g, 36, 36, width - 72, height - 72, 14)
      g.stroke()
      // A band of triangles, as on the bronze drums of Đông Sơn.
      g.fillStyle = PAPER
      for (let x = 58; x < width - 70; x += 22) {
        for (const [base, tip] of [[50, 66], [height - 50, height - 66]]) {
          g.beginPath()
          g.moveTo(x, base)
          g.lineTo(x + 9, tip)
          g.lineTo(x + 18, base)
          g.fill()
        }
      }
      g.save()
      g.translate(215, 84)
      g.scale(1.7, 1.7)
      icon(g)
      g.restore()
      printText(g, title, [width / 2, 303], [470, 90], { largest: 84, color: PAPER })
    }),
  )
}

// ---------- Arenas ----------

// The top of the tray is painted as each side of the table sees it, in units: along the frame, and from
// the rim up to it. The band of the frame is a square that repeats along each rail.

/** Cement tiles, as they cover the floors of old houses in Saigon. */
function cementFloor(): Surface {
  const [teal, brick, ochre, cream, ink] = ['#3f7d77', '#a7432e', '#d69f49', '#ecdfc4', '#2f4247']
  const [count, size] = [4, 256]
  const petal = new Path2D('M0 0C-10-13-10-29 0-43C10-29 10-13 0 0z')
  const vein = new Path2D('M0-9C-3.6-17-3.6-27 0-35C3.6-27 3.6-17 0-9z')
  const surface = painted(count * size, count * size, (g, isRelief) => {
    const disc = (x: number, y: number, radius: number, color: string) => {
      g.fillStyle = color
      g.beginPath()
      g.arc(x, y, radius, 0, 7)
      g.fill()
    }
    const random = randomFrom(83)
    for (let i = 0; i < count ** 2; i++) {
      g.save()
      g.scale(size / 100, size / 100)
      g.translate((i % count) * 100, Math.floor(i / count) * 100)
      g.beginPath()
      g.rect(0, 0, 100, 100)
      g.clip()
      g.fillStyle = isRelief ? `rgb(200 ${105 + random() * 50} 0)` : cream
      g.fillRect(0, 0, 100, 100)
      if (!isRelief) {
        // Four tiles together make the rosette around each joint.
        for (const [x, y] of [[0, 0], [100, 0], [0, 100], [100, 100]]) {
          for (const [radius, color] of [[36, teal], [30, cream], [26, brick], [15, cream], [10, ochre]] as const) disc(x, y, radius, color)
        }
        g.save()
        g.translate(50, 50)
        for (let k = 0; k < 4; k++) {
          g.rotate(Math.PI / 2)
          fill(g, 'M-11-50L0-41L11-50z', ink)
          for (const [turn, reach, outer, inner] of [[Math.PI / 4, 0.62, ochre, cream], [0, 0.92, teal, cream]] as const) {
            g.save()
            g.rotate(turn)
            g.scale(reach, reach)
            g.fillStyle = outer
            g.fill(petal)
            g.fillStyle = inner
            g.fill(vein)
            g.restore()
          }
        }
        disc(0, 0, 8.5, brick)
        disc(0, 0, 3.6, cream)
        g.restore()
        // No two tiles leave the press with the same strength of color.
        g.fillStyle = `rgb(${random() < 0.5 ? '70 48 30' : '255 246 224'} / ${random() * 0.13})`
        g.fillRect(0, 0, 100, 100)
      }
      g.strokeStyle = isRelief ? 'rgb(40 235 0)' : '#a8977b'
      g.lineWidth = 1.6
      g.strokeRect(0, 0, 100, 100)
      g.restore()
    }
  })
  return spanning(surface, 4.4, 4.4)
}

const cementBorder = (): Surface =>
  painted(256, 256, (g, isRelief) => {
    g.scale(2.56, 2.56)
    g.fillStyle = isRelief ? 'rgb(190 120 0)' : '#3f7d77'
    g.fillRect(0, 0, 100, 100)
    if (!isRelief) {
      for (const [y, h, color] of [[0, 9, '#2f4247'], [9, 5, '#ecdfc4'], [86, 5, '#ecdfc4'], [91, 9, '#2f4247']] as const) {
        g.fillStyle = color
        g.fillRect(0, y, 100, h)
      }
      fill(g, 'M50 17L83 50L50 83L17 50z', '#ecdfc4')
      fill(g, 'M50 26L74 50L50 74L26 50z', '#a7432e')
      fill(g, 'M50 39L61 50L50 61L39 50z', '#d69f49')
      for (const x of [0, 100]) fill(g, `M${x} 34L${x + 14} 50L${x} 66L${x - 14} 50z`, '#ecdfc4')
    }
    g.strokeStyle = isRelief ? 'rgb(40 230 0)' : '#a8977b'
    g.lineWidth = 1.6
    g.strokeRect(0, -10, 100, 120)
  })

const GLAZE = '#eff2ed'
const COBALT = '#1d4790'

/** One stroke of a brush full of cobalt: the pigment runs into the glaze around it. */
export function brush(g: Painter, path: Path2D, width: number): void {
  g.lineCap = g.lineJoin = 'round'
  for (const [size, color] of [[2.3, 'rgb(74 118 184 / 0.3)'], [1, COBALT]] as const) {
    g.lineWidth = width * size
    g.strokeStyle = color
    g.stroke(path)
  }
}

/** The fine net of cracks in the glaze that Bát Tràng is known for. */
function crackle(g: Painter, width: number, height: number, isRelief: boolean): void {
  const random = randomFrom(101)
  g.lineWidth = 1
  g.strokeStyle = isRelief ? 'rgb(120 60 0)' : 'rgb(96 104 96 / 0.2)'
  for (let i = 0; i < 150; i++) {
    let [x, y, turn] = [random() * width, random() * height, random() * 7]
    g.beginPath()
    g.moveTo(x, y)
    for (let k = 0; k < 7; k++) {
      turn += (random() - 0.5) * 1.5
      g.lineTo((x += Math.cos(turn) * 26), (y += Math.sin(turn) * 26))
    }
    g.stroke()
  }
}

/** Blue on white: waves along the frame, and a lotus vine around the whole table. */
function porcelain(): Surface {
  const [width, height] = [1024, 768]
  const lotus = (g: Painter) => {
    for (const turn of [-1.25, 1.25, -0.82, 0.82, -0.4, 0.4, 0]) {
      g.save()
      g.rotate(turn)
      const petal = new Path2D('M0 8C-34-22-30-74 0-104C30-74 34-22 0 8z')
      const tint = g.createLinearGradient(0, 0, 0, -104)
      tint.addColorStop(0, GLAZE)
      tint.addColorStop(0.55, '#c3d3e8')
      tint.addColorStop(1, '#3f6cb0')
      g.fillStyle = tint
      g.fill(petal)
      brush(g, petal, 4)
      g.restore()
    }
  }
  const surface = painted(width, height, (g, isRelief) => {
    g.fillStyle = isRelief ? 'rgb(150 56 0)' : GLAZE
    g.fillRect(0, 0, width, height)
    if (!isRelief) {
      // Up is towards the frame, whose edge comes at 40.
      for (const [y, size] of [[52, 9], [70, 3], [196, 3], [212, 7], [640, 7], [656, 3]]) {
        brush(g, new Path2D(`M-20 ${y}h${width + 40}`), size)
      }
      const step = width / 12
      for (let row = 0; row < 3; row++) {
        for (let i = -1; i < 13; i++) {
          const [x, y] = [(i + (row % 2) / 2) * step, 182 - row * 38]
          g.save()
          g.beginPath()
          g.rect(-20, 74, width + 40, 120)
          g.clip()
          for (const [reach, shade] of [[42, '#dbe5f1'], [28, '#9db8dc'], [13, '#3f6cb0']] as const) {
            const arc = new Path2D()
            arc.arc(x + step / 2, y + 12, reach, Math.PI, 0)
            g.fillStyle = shade
            g.fill(arc)
            brush(g, arc, 2.4)
          }
          g.restore()
        }
      }
      const vine = new Path2D(`M-256 426c86-150 170-150 256 0s170 150 256 0s170-150 256 0s170 150 256 0s170-150 256 0`)
      brush(g, vine, 7)
      for (const [x, y, turn] of [[128, 352, 0], [384, 500, Math.PI], [640, 352, 0], [896, 500, Math.PI]]) {
        g.save()
        g.translate(x, y)
        g.rotate(turn)
        // Two leaves that roll off the vine on the other side of the blossom.
        for (const side of [-1, 1]) {
          g.save()
          g.scale(side, 1)
          const leaf = new Path2D('M8 34C34 26 92 34 100 74C104 104 66 108 56 84C46 62 26 54 8 34z')
          g.fillStyle = '#86a6d4'
          g.fill(leaf)
          brush(g, leaf, 3.4)
          brush(g, new Path2D('M20 42C48 48 74 62 82 88'), 2)
          g.restore()
        }
        g.translate(0, 26)
        g.scale(0.94, 0.94)
        lotus(g)
        g.restore()
      }
      for (const [x, y] of [[0, 330], [256, 520], [512, 330], [768, 520], [1024, 330]]) {
        for (let k = 0; k < 3; k++) {
          const dot = new Path2D()
          dot.arc(x + (k - 1) * 22, y + (k === 1 ? -12 : 0), 5, 0, 7)
          g.fillStyle = COBALT
          g.fill(dot)
        }
      }
    }
    crackle(g, width, height, isRelief)
  })
  return spanning(surface, 4.6, 3.45)
}

const porcelainBorder = (): Surface =>
  painted(256, 256, (g, isRelief) => {
    g.fillStyle = isRelief ? 'rgb(150 56 0)' : GLAZE
    g.fillRect(0, 0, 256, 256)
    if (!isRelief) {
      for (const [y, size] of [[26, 12], [46, 4], [210, 4], [230, 12]]) brush(g, new Path2D(`M-20 ${y}h300`), size)
      // The meander that goes on without an end.
      brush(g, new Path2D('M-20 184H40V76H216V154H100V116H164M216 184H276M40 184H216V184'), 11)
    }
    crackle(g, 256, 256, isRelief)
  })

const THREADS: Record<string, string> = { K: '#23212f', R: '#b22a20', Y: '#e4a72f', W: '#f1e6cf', G: '#2f7a55', P: '#c4476f' }

/** Cloth, stitch by stitch: every letter is a thread. */
function woven(columns: number, rows: number, threadAt: (column: number, row: number) => string): Surface {
  const size = 8
  return painted(columns * size, rows * size, (g, isRelief) => {
    const random = randomFrom(89)
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const [x, y] = [column * size, row * size]
        g.fillStyle = isRelief ? 'rgb(70 245 0)' : THREADS[threadAt(column, row)]
        g.fillRect(x, y, size, size)
        // Threads bulge in their middle, and no two take the dye alike.
        if (isRelief) g.fillStyle = 'rgb(200 225 0)'
        else g.fillStyle = `rgb(${random() < 0.55 ? '0 0 0' : '255 240 214'} / ${random() * 0.13})`
        g.fillRect(x + 1, y + 1, size - 2, size - 2)
        if (!isRelief) {
          g.fillStyle = 'rgb(0 0 0 / 0.24)'
          g.fillRect(x, y + size - 1, size, 1)
        }
      }
    }
  })
}

/** From the middle of a stitch pattern that repeats every `period` stitches. */
const offset = (at: number, period: number) => Math.abs((at % period) - (period - 1) / 2)

/** Rows of zigzags, and diamonds within diamonds. */
const zigzag = (column: number, row: number, threads: string) => threads[Math.floor((row + offset(column, 16)) / 3) % threads.length]
const diamond = (column: number, row: number, period: number, threads: string) =>
  threads[Math.min(Math.floor((offset(column, period) + offset(row, period)) / 3), threads.length - 1)]

/** Bands of the northwestern highlands, parallel to each side of the frame. */
function brocade(): Surface {
  const BANDS: readonly [rows: number, thread: (column: number, row: number) => string][] = [
    [9, () => 'K'],
    [2, () => 'Y'],
    [3, () => 'R'],
    [18, (column, row) => zigzag(column, row, 'KRYKGW')],
    [3, () => 'R'],
    [2, () => 'Y'],
    [3, () => 'K'],
    [32, (column, row) => diamond(column, row, 32, 'YKWRRKPKKKG')],
    [3, () => 'K'],
    [2, () => 'Y'],
    [3, () => 'G'],
    [16, (column, row) => diamond(column, row, 16, 'WPKKYK')],
    [3, () => 'G'],
    [2, () => 'Y'],
    [3, () => 'R'],
    [21, (column, row) => zigzag(column, row, 'KRYKGW')],
    [3, () => 'R'],
  ]
  const threads = BANDS.flatMap(([rows, thread]) => Array.from({ length: rows }, (_, row) => (column: number) => thread(column, row)))
  return spanning(woven(64, threads.length, (column, row) => threads[row](column)), 1.72, 3.45)
}

const brocadeBorder = (): Surface =>
  woven(32, 32, (column, row) => 'KKKYYRR'[Math.min(row, 31 - row)] ?? diamond(column, row, 32, 'YRRKWKKG'))

/** Everything that an arena is made of, apart from plain oak and lacquer. */
export const ARENA_SURFACES: Record<Exclude<Arena, 'OAK'>, () => { tray: Surface; frame: Surface }> = {
  CEMENT: () => ({ tray: cementFloor(), frame: cementBorder() }),
  CERAMIC: () => ({ tray: porcelain(), frame: porcelainBorder() }),
  BROCADE: () => ({ tray: brocade(), frame: brocadeBorder() }),
}

/** The soft dark spot under everything that touches the ground. White, so that materials can tint it. */
export function softSpot(): Texture {
  return picture(
    canvas(128, 128, (g) => {
      const spot = g.createRadialGradient(64, 64, 0, 64, 64, 64)
      for (let i = 0; i <= 10; i++) spot.addColorStop(i / 10, `rgb(255 255 255 / ${(1 - (i / 10) ** 2) ** 2})`)
      g.fillStyle = spot
      g.fillRect(0, 0, 128, 128)
    }),
  )
}

/** What leads to the place where a figure is about to come down, stamped in white, so that materials can tint it. */
export function footprints(): Record<'ring' | 'step', Texture> {
  const stamp = (paint: (g: Painter) => void) =>
    picture(
      canvas(256, 256, (g) => {
        g.translate(128, 128)
        g.strokeStyle = g.fillStyle = '#ffffff'
        paint(g)
      }),
    )
  return {
    /** A broken circle with four arrows that point at its middle. */
    ring: stamp((g) => {
      for (let i = 0; i < 4; i++) {
        g.rotate(Math.PI / 2)
        g.lineWidth = 15
        g.beginPath()
        g.arc(0, 0, 100, 0.2, Math.PI / 2 - 0.2)
        g.stroke()
        fill(g, 'M-19-124L19-124L0-86z', '#ffffff')
      }
      g.lineWidth = 4
      g.beginPath()
      g.arc(0, 0, 80, 0, 7)
      g.stroke()
    }),
    /** An arrowhead, pointing up. */
    step: stamp((g) => fill(g, 'M0-84L92 34L56 72L0 0L-56 72L-92 34z', '#ffffff')),
  }
}

/** A painted signboard, `aspect` times as wide as it is high. */
export function signboard(text: string, ground: string, aspect: number, color = PAPER): Texture {
  const [width, height] = aspect > 2 ? [512, 512 / aspect] : [192, 192 / aspect]
  return picture(
    canvas(width, height, (g) => {
      g.fillStyle = ground
      g.fillRect(0, 0, width, height)
      const edge = height * 0.09
      g.strokeStyle = color
      g.lineWidth = height * 0.04
      roundRect(g, edge, edge, width - 2 * edge, height - 2 * edge, height * 0.09)
      g.stroke()
      printText(g, text, [width / 2, height * 0.54], [width * 0.88, height * 0.86], { largest: height * 0.66, color })
    }),
  )
}
