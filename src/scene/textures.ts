import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import { BOARD } from '../engine/boardData'
import type { Tile } from '../engine/types'
import { BOARD_YAW, spotOf, TILE_DEPTH } from './layout'
import { GROUP_INK, money } from './print'
import { HOANG_SA, MAINLAND, onMap, TRUONG_SA, type LonLat } from './vietnam'

// Every picture in the scene is painted here, on canvases, when the table is set up.

type Painter = CanvasRenderingContext2D
type RGB = readonly [r: number, g: number, b: number]

const FONT = '"Be Vietnam Pro", sans-serif'
const INK = '#2f2018'
const INK_SOFT = '#67503d'
const PAPER = '#fbf4e2'
const BRICK = '#a8321f'

/** Canvas text silently falls back to another font unless the web font is there first. */
export async function loadFonts(): Promise<void> {
  // The font comes in one file per script, picked by the letters asked for.
  const letters = BOARD.map((tile) => tile.name).join('') + 'CỜ TỶ PHÚ VIỆT NAM XUẤT PHÁT THẾ CHẤP'
  await Promise.all(['500', '700', '800'].map((weight) => document.fonts.load(`${weight} 32px ${FONT}`, letters)))
}

// ---------- Canvas helpers ----------

function canvas(width: number, height: number, paint: (g: Painter) => void): HTMLCanvasElement {
  const sheet = document.createElement('canvas')
  sheet.width = Math.round(width)
  sheet.height = Math.round(height)
  paint(sheet.getContext('2d')!)
  return sheet
}

/** Colors, as opposed to `relief`. */
function picture(sheet: HTMLCanvasElement): Texture {
  const texture = new CanvasTexture(sheet)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Numbers rather than colors: height in the red channel, roughness in the green one. */
function relief(sheet: HTMLCanvasElement): Texture {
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
export interface Surface {
  map: Texture
  bumpMap: Texture
  roughnessMap: Texture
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
export function roofTiles(): Surface {
  const [size, count] = [512, 8]
  const step = size / count
  const paint = (g: Painter, isRelief: boolean) => {
    g.fillStyle = isRelief ? 'rgb(20 220 0)' : '#6d2b1b'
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
          const lightness = 38 + tone * 9
          const [hue, saturation] = [11 + warmth * 7, 52 + tone * 12]
          slope.addColorStop(0, `hsl(${hue} ${saturation}% ${lightness - 12}%)`)
          slope.addColorStop(0.5, `hsl(${hue} ${saturation}% ${lightness}%)`)
          slope.addColorStop(1, `hsl(${hue + 4} ${saturation}% ${lightness + 9}%)`)
        }
        g.fillStyle = slope
        g.fill(scale)
        g.lineWidth = isRelief ? 3 : 2.5
        g.strokeStyle = isRelief ? 'rgb(30 230 0)' : '#5d2315'
        g.stroke(scale)
      }
    }
  }
  const both = repeating(relief(canvas(size, size, (g) => paint(g, true))))
  return { map: repeating(picture(canvas(size, size, (g) => paint(g, false)))), bumpMap: both, roughnessMap: both }
}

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

function printText(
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

function roundRect(g: Painter, x: number, y: number, w: number, h: number, radius: number): void {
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

const fill = (g: Painter, path: string, color: string) => {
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

/** Printed on a card of 100 by 160, the way its reader sees it. */
function printSideTile(g: Painter, index: number): void {
  const tile = BOARD[index]
  const { inner } = spotOf(index)
  // The strip belongs at the inner edge, and the outer one stays free for the owner's ribbon.
  const isStripOnTop = inner === -1
  if (tile.kind === 'STREET') {
    printBlock(g, [6, isStripOnTop ? 6 : 121, 88, 33], 7, GROUP_INK[tile.group])
    printText(g, tile.name, [50, isStripOnTop ? 78 : 55], [87, 66], { largest: 23 })
    printText(g, money(tile.price), [50, isStripOnTop ? 129 : 104], [84, 24], { largest: 18.5, weight: 700, color: INK_SOFT })
    return
  }
  const top = isStripOnTop ? 0 : 10
  printText(g, tile.name, [50, top + 32], [88, 46], { largest: 20 })
  g.save()
  g.translate(23, top + 60)
  g.scale(0.54, 0.54)
  iconOf(tile, index)?.(g)
  g.restore()
  const amount = 'price' in tile ? money(tile.price) : tile.kind === 'TAX' ? `Nộp ${money(tile.amount)}` : ''
  if (amount) printText(g, amount, [50, top + 131], [88, 24], { largest: 18.5, weight: 700, color: INK_SOFT })
}

/** Printed on a card of 160 by 160 whose text runs along the diagonal: level, once the board is turned. */
function printCorner(g: Painter, index: number): void {
  if (index === 10) {
    // The floor of the cell, at the inner corner.
    roundRect(g, 63, 5, 92, 92, 5)
    g.fillStyle = '#8b7a68'
    g.fill()
    g.save()
    g.clip()
    g.strokeStyle = '#75644f'
    g.lineWidth = 1.6
    for (let i = 0; i < 8; i++) g.stroke(new Path2D(`M60 ${5 + i * 13}h100M${69 + i * 13 + (i % 2) * 6} 0v100`))
    g.restore()
    g.strokeStyle = INK
    g.lineWidth = 1.5
    g.stroke()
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
      printText(g, 'THĂM TÙ', [-66, 0], [62, 50], { largest: 19 })
      printText(g, 'TRONG TÙ', [44, 1], [78, 50], { largest: 18, color: '#f7ecd2' })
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
    g.fillStyle = PAPER
    g.fillRect(0, 0, columns * 100, rows * 100)
    for (const index of BOARD.keys()) {
      const { x, y, width } = place(index)
      g.save()
      g.translate(x * 100, y * 100)
      // A hint of age towards the edges, then the thin line that frames every printed tile.
      const age = g.createRadialGradient(width * 50, 80, 30, width * 50, 80, 115)
      age.addColorStop(0, 'rgb(214 187 134 / 0)')
      age.addColorStop(1, 'rgb(214 187 134 / 0.42)')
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
  const [title, ground, icon] =
    deck === 'CHANCE' ? (['CƠ HỘI', '#c9532d', ICONS.question] as const) : (['KHÍ VẬN', '#2c7a68', ICONS.coin] as const)
  return picture(
    canvas(width, height, (g) => {
      g.fillStyle = PAPER
      g.fillRect(0, 0, width, height)
      roundRect(g, 20, 20, width - 40, height - 40, 22)
      g.fillStyle = ground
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

/** A veil over the whole tile, with the pawnbroker's stamp on it. */
export function mortgageStamp(): Texture {
  return picture(
    canvas(400, 400 * TILE_DEPTH, (g) => {
      const height = 400 * TILE_DEPTH
      roundRect(g, 8, 8, 384, height - 16, 26)
      g.fillStyle = 'rgb(226 217 200 / 0.74)'
      g.fill()
      g.translate(200, height / 2)
      g.rotate(-0.3)
      g.strokeStyle = BRICK
      g.lineWidth = 13
      roundRect(g, -172, -92, 344, 184, 20)
      g.stroke()
      g.lineWidth = 4
      roundRect(g, -156, -76, 312, 152, 12)
      g.stroke()
      printText(g, 'THẾ CHẤP', [0, 4], [290, 150], { largest: 78, color: BRICK })
      // Where the rubber did not quite touch the card.
      const random = randomFrom(71)
      g.globalCompositeOperation = 'destination-out'
      for (let i = 0; i < 260; i++) {
        g.globalAlpha = 0.25 + random() * 0.5
        g.beginPath()
        g.arc((random() - 0.5) * 350, (random() - 0.5) * 190, 0.8 + random() * 2.4, 0, 7)
        g.fill()
      }
    }),
  )
}

/** Six faces in a row, 1 to 6: the cream die above, the vermilion one below. */
export function diceFaces(): Surface {
  const cell = 160
  const PIPS: readonly (readonly (readonly [number, number])[])[] = [
    [[0, 0]],
    [[-1, -1], [1, 1]],
    [[-1, -1], [0, 0], [1, 1]],
    [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  ]
  const paint = (g: Painter, color: (die: number, pips: number) => readonly [face: string, pip: string]) => {
    for (let die = 0; die < 2; die++) {
      for (const [i, pips] of PIPS.entries()) {
        const [face, pip] = color(die, i + 1)
        g.fillStyle = face
        g.fillRect(i * cell, die * cell, cell, cell)
        g.fillStyle = pip
        for (const [x, y] of pips) {
          g.beginPath()
          g.arc((i + 0.5 + x * 0.235) * cell, (die + 0.5 + y * 0.235) * cell, cell * (i === 0 ? 0.17 : 0.098), 0, 7)
          g.fill()
        }
      }
    }
  }
  const [width, height] = [6 * cell, 2 * cell]
  const both = relief(canvas(width, height, (g) => paint(g, () => ['rgb(210 80 0)', 'rgb(30 130 0)'])))
  const map = canvas(width, height, (g) =>
    paint(g, (die, pips) => (die === 0 ? ['#fbf1d9', pips === 1 ? '#c1301f' : '#231812'] : ['#bf2f1e', '#fdf3dc'])),
  )
  return { map: picture(map), bumpMap: both, roughnessMap: both }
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
