import { LinearFilter, MathUtils, Sprite, SpriteMaterial, Vector3, type PerspectiveCamera, type Texture } from 'three'
import { canvas, INK, PAPER_WHITE, picture, printText, roundRect, textWidth } from './textures'

const { clamp, degToRad } = MathUtils
const HEIGHT = 128

interface TagLook {
  /** The band around the paper. */
  edge: string
  /** A fine line inside of a narrower band. */
  line?: string
  ink?: string
  /** Of the letters, compared to the 128 of the whole tag. */
  size?: number
}

/**
 * A small paper sign above the board. It faces the viewer, stays as large as it is on every screen, and moves aside
 * where the screen ends.
 */
export class Tag {
  readonly sprite: Sprite
  /** Grows and shrinks it for a moment. */
  pop = 1
  /** From -1 to 1: to the left or to the right of its place, instead of in the middle. */
  lean = 0
  private readonly sheet: HTMLCanvasElement
  private readonly map: Texture
  private readonly width: number
  /** How much of the canvas the paper takes, from side to side. */
  private share = 1

  /**
   * `heightAt` gets the pixels that one unit of the board takes up there, and returns those for the tag. At most half
   * of `HEIGHT`, or a quarter with `isSmall`: letters stay sharp when they are made only a little smaller.
   */
  constructor(heightAt: (unit: number) => number, { width = 512, isSmall = false } = {}) {
    const size = isSmall ? 0.5 : 1
    this.sheet = canvas(width * size, HEIGHT * size, (g) => g.scale(size, size))
    this.map = picture(this.sheet)
    Object.assign(this.map, { generateMipmaps: false, minFilter: LinearFilter })
    this.width = width
    this.sprite = new Sprite(
      new SpriteMaterial({ map: this.map, sizeAttenuation: false, depthTest: false, fog: false, toneMapped: false }),
    )
    this.sprite.center.set(0.5, 0)
    this.sprite.renderOrder = 9
    this.sprite.onBeforeRender = ({ domElement }, _, camera) => {
      const { clientWidth, clientHeight } = domElement
      const lens = 2 * Math.tan(degToRad((camera as PerspectiveCamera).fov / 2))
      const at = this.sprite.getWorldPosition(new Vector3())
      const pixels = heightAt(clientHeight / lens / at.distanceTo(camera.position))
      const height = (lens * pixels) / clientHeight
      this.sprite.scale.set((height * width) / HEIGHT, height, 1).multiplyScalar(this.pop)
      // From here on in shares of half the screen.
      const reach = (pixels * width) / HEIGHT / clientWidth
      const { x } = at.project(camera)
      const half = reach * this.share
      const edge = Math.max(1 - half, 0)
      this.sprite.center.x = 0.5 + (x - clamp(x + this.lean * half, -edge, edge)) / (2 * reach)
      this.sprite.updateMatrixWorld()
    }
  }

  write(text: string, { edge, line, ink = INK, size = 78 }: TagLook): void {
    const g = this.sheet.getContext('2d')!
    const { width } = this
    g.clearRect(0, 0, width, HEIGHT)
    const wide = clamp(textWidth(g, text, size) + 60, 150, width)
    const band = line ? 5 : 11
    const paper = (inset: number, radius: number) =>
      roundRect(g, (width - wide) / 2 + inset, 8 + inset, wide - 2 * inset, HEIGHT - 16 - 2 * inset, radius)
    paper(0, 26)
    g.fillStyle = edge
    g.fill()
    paper(band, 26 - band * 0.8)
    g.fillStyle = PAPER_WHITE
    g.fill()
    if (line) {
      paper(13, 15)
      g.strokeStyle = line
      g.lineWidth = 4
      g.stroke()
    }
    // The marks above the capitals need room, too.
    printText(g, text, [width / 2, HEIGHT / 2 + size * 0.11], [wide - 40, HEIGHT], { largest: size, color: ink })
    this.share = wide / width
    this.map.needsUpdate = true
  }

  dispose(): void {
    this.sprite.removeFromParent()
    this.map.dispose()
    this.sprite.material.dispose()
  }
}
