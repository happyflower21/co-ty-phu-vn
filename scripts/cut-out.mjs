// Cuts the pictures in tmp_assets/images/ out of their white ground, for public/avatars/ and public/icons/.
//
//   node scripts/cut-out.mjs [name ...]
//
// Whatever is newer in public/ than its original is left alone, unless it is asked for by name.

import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import sharp from 'sharp'

const FROM = join(import.meta.dirname, '../tmp_assets/images')
const PUBLIC = join(import.meta.dirname, '../public')
const SIZE = 512
/** Leaves room for the soft edge, so that it is not cut off straight. */
const MARGIN = 4

const FOLDERS = {
  avatars: ['robot', 'cub', 'pho', 'phin', 'dragon', 'cyclo'],
  icons: ['sell-house', 'mortgage-seal', 'gold-coin', 'warning-pin'],
}

/** The ground is this light, and things have more color or a line around them. */
const PAPER = { light: 243, color: 14, line: 7 }
/** Right below a thing, its shadow is darker and sharper, and has some of its color. */
const SHADOW = { light: 120, color: 26, line: 26 }
/** Through a gap in a thing, plain white can be seen. It ends at once, but a spot of light on metal fades out. */
const GAP = { light: 251, pixels: 60, away: 6, dark: 170 }
/** White and bare metal look just like the ground: nothing is taken out of these, and little from below them. */
const PALE = ['pho', 'phin']
/** Shadows are looked for from here on down, as a share of the height: only below what has metal on it. */
const SHADE_FROM = { cub: 0.72, cyclo: 0.72, pho: 0.72, phin: 0.72 }
/** This many pixels along the edge are a mixture of the thing and the white behind it. */
const RIM = 3
/** Loose bits smaller than this share of the thing are dust, or steam. */
const DUST = 0.002

/** Which pixels belong to the thing itself. */
function thingIn(rgb, width, height, name) {
  const isPale = PALE.includes(name)
  const count = width * height
  const [light, color] = [new Float32Array(count), new Uint8Array(count)]
  for (let i = 0; i < count; i++) {
    const [r, g, b] = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]]
    light[i] = Math.min(r, g, b)
    color[i] = Math.max(r, g, b) - light[i]
  }
  const around = (x, y, work) => {
    for (let v = Math.max(y - 1, 0); v <= Math.min(y + 1, height - 1); v++)
      for (let u = Math.max(x - 1, 0); u <= Math.min(x + 1, width - 1); u++) work(v * width + u)
  }
  /** Without the grain of the picture. */
  const calm = light.map((_, i) => {
    let [sum, n] = [0, 0]
    around(i % width, Math.floor(i / width), (j) => ((sum += light[j]), n++))
    return sum / n
  })
  const slope = calm.map((_, i) => {
    let [low, high] = [255, 0]
    around(i % width, Math.floor(i / width), (j) => ((low = Math.min(low, calm[j])), (high = Math.max(high, calm[j]))))
    return high - low
  })
  const rows = Array.from({ length: height }, (_, y) => y).filter((y) => light.subarray(y * width, (y + 1) * width).some((level) => level < 150))
  const floor = rows[0] + (rows.at(-1) - rows[0]) * (SHADE_FROM[name] ?? 0.4)

  const isThing = new Uint8Array(count).fill(1)
  const flood = (start, isGround) => {
    const found = [start]
    isThing[start] = 0
    for (let k = 0; k < found.length; k++) {
      const [x, y] = [found[k] % width, Math.floor(found[k] / width)]
      for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        const j = v * width + u
        if (u < 0 || v < 0 || u >= width || v >= height || !isThing[j] || !isGround(j)) continue
        isThing[j] = 0
        found.push(j)
      }
    }
    return found
  }
  const isLike = (ground) => (i) => calm[i] >= ground.light && color[i] < ground.color && slope[i] < ground.line
  const [isPaper, isShadow] = [isLike(PAPER), isLike(isPale ? { ...PAPER, light: SHADOW.light } : SHADOW)]
  const isGround = (i) => isPaper(i) || (i > floor * width && isShadow(i))
  for (const corner of [0, width - 1, count - width, count - 1]) if (isThing[corner]) flood(corner, isGround)
  const isGap = isLike({ ...PAPER, light: GAP.light })
  for (let i = 0; i < count && !isPale; i++) {
    if (!isThing[i] || !isGap(i)) continue
    const gap = flood(i, isGap)
    const rim = gap.filter((j) => isThing[j - 1] || isThing[j + 1] || isThing[j - width] || isThing[j + width])
    const sharp = rim.filter((j) => [1, -1, width, -width].some((way) => light[j + way * GAP.away] < GAP.dark))
    if (gap.length < GAP.pixels || sharp.length < rim.length / 2) for (const j of gap) isThing[j] = 1
    // A shadow in it goes as well.
    else for (const j of gap) flood(j, isGround)
  }
  return isThing
}

/** Only the parts that are large enough to be meant. */
function withoutDust(isThing, width) {
  const part = new Int32Array(isThing.length).fill(-1)
  const sizes = []
  for (let i = 0; i < isThing.length; i++) {
    if (!isThing[i] || part[i] >= 0) continue
    const found = [i]
    part[i] = sizes.length
    for (let k = 0; k < found.length; k++) {
      const x = found[k] % width
      for (const j of [x > 0 ? found[k] - 1 : -1, x < width - 1 ? found[k] + 1 : -1, found[k] - width, found[k] + width]) {
        if (j < 0 || j >= isThing.length || !isThing[j] || part[j] >= 0) continue
        part[j] = sizes.length
        found.push(j)
      }
    }
    sizes.push(found.length)
  }
  const least = DUST * sizes.reduce((sum, size) => sum + size, 0)
  return isThing.map((is, i) => (is && sizes[part[i]] >= least ? 1 : 0))
}

/** Takes the white out of the pixels along the edge, and says how much of the thing is left in each: from 0 to 255. */
function unmix(rgb, isThing, width) {
  const steps = Array.from({ length: RIM * 2 + 1 }, (_, i) => i - RIM)
  const around = steps.flatMap((dy) => steps.map((dx) => ({ jump: dy * width + dx, far: Math.hypot(dx, dy) }))).filter(({ far }) => far <= RIM + 0.5)
  const lightOf = (i) => Math.min(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2])
  const [clean, share] = [Buffer.from(rgb), Buffer.alloc(isThing.length)]
  for (let i = 0; i < isThing.length; i++) {
    if (!isThing[i]) continue
    share[i] = 255
    if (around.every(({ jump }) => isThing[i + jump] !== 0)) continue
    // The darkest pixel nearby is all thing.
    const pure = around.reduce((best, { jump }) => (isThing[i + jump] && lightOf(i + jump) < lightOf(best) ? i + jump : best), i)
    const part = Math.min(Math.max((250 - lightOf(i)) / Math.max(250 - lightOf(pure), 1), 0), 1)
    share[i] = Math.round(part * 255)
    for (let c = 0; c < 3; c++) {
      const own = part > 0.15 ? (rgb[i * 3 + c] - (1 - part) * 253) / part : rgb[pure * 3 + c]
      clean[i * 3 + c] = Math.min(Math.max(Math.round(own), 0), 255)
    }
  }
  return { clean, share }
}

export async function cutOut(from, to, stands) {
  const { data: rgb, info } = await sharp(from).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const isThing = withoutDust(thingIn(rgb, width, height, basename(from, '.png')), width)
  const { clean, share } = unmix(rgb, isThing, width)
  let [left, top, right, bottom] = [width, height, 0, 0]
  for (let i = 0; i < share.length; i++) {
    if (share[i] < 32) continue
    const [x, y] = [i % width, Math.floor(i / width)]
    ;[left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)]
  }
  const cut = await sharp(clean, { raw: { width, height, channels: 3 } })
    .joinChannel(share, { raw: { width, height, channels: 1 } }).png().toBuffer()
  const room = SIZE - 2 * MARGIN
  const thing = await sharp(cut).extract({ left, top, width: right - left, height: bottom - top })
    .resize(room, room, { fit: 'inside', kernel: 'lanczos3' }).toBuffer({ resolveWithObject: true })
  const [w, h] = [thing.info.width, thing.info.height]
  mkdirSync(dirname(to), { recursive: true })
  // Never half a file where the game would find it.
  await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    // Figures stand on the lower edge. Icons hover in the middle.
    .composite([{ input: thing.data, left: Math.round((SIZE - w) / 2), top: stands ? SIZE - MARGIN - h : Math.round((SIZE - h) / 2) }])
    .webp({ quality: 86, alphaQuality: 95, effort: 6 }).toFile(`${to}.part`)
  renameSync(`${to}.part`, to)
  return statSync(to).size
}

if (process.argv[1] === import.meta.filename) {
  const asked = process.argv.slice(2)
  for (const file of existsSync(FROM) ? readdirSync(FROM).filter((name) => name.endsWith('.png')) : []) {
    const name = basename(file, '.png')
    const folder = Object.keys(FOLDERS).find((key) => FOLDERS[key].includes(name))
    // The others are only there to be made into models.
    if (!folder) continue
    const [from, to] = [join(FROM, file), join(PUBLIC, folder, `${name}.webp`)]
    if (asked.length ? !asked.includes(name) : existsSync(to) && statSync(to).mtimeMs >= statSync(from).mtimeMs) continue
    console.log(`${folder}/${name}.webp: ${Math.round((await cutOut(from, to, folder === 'avatars')) / 1024)} KB`)
  }
}
