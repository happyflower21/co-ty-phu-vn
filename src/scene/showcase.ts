import { DirectionalLight, Group, MathUtils, PerspectiveCamera, Scene, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import type { DiceSet, Token } from '../engine/types'
import { buildBoard } from './boardBuilder'
import { Callouts } from './callouts'
import { DiceCup } from './dice'
import { CLOSE_UP, Kit, SUNS } from './kit'
import { buildFigure } from './modelsBuilder'
import { mixPaints, type Paints } from './paints'
import type { Arena } from './print'
import { Pacer, QUALITY_LOOKS, type Quality, type QualityLook } from './quality'
import { closeRenderer, isCalm, keepDrawing, makeRenderer, makeRoomLight, release, releasePaint } from './studio'
import { softSpot } from './textures'

export type Exhibit = { kind: 'TOKEN'; choice: Token } | { kind: 'DICE'; choice: DiceSet } | { kind: 'ARENA'; choice: Arena }

/** Distance, height of the camera's aim, and how steeply it looks down in degrees from above. */
const SHOTS: Record<Exhibit['kind'], readonly [distance: number, aim: number, phi: number]> = {
  TOKEN: [3.8, 0.34, 68],
  // With room above them for what they add up to.
  DICE: [4.3, 0.45, 58],
  ARENA: [37, -0.6, 47],
}
const ENTRANCE_MS = 380
/** Enough for how slowly a piece turns by itself. */
const TURNING_FPS = 30
/** How far dice that hit the turntable shake it. */
const JOLT = 0.03

/** One piece on a turntable, to look at from all sides before choosing it. */
export class Showcase {
  private readonly host: HTMLElement
  private readonly renderer: WebGLRenderer
  private readonly room: WebGLRenderTarget
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(32, 1, 0.5, 80)
  private readonly sun = new DirectionalLight('#fff3dc', 3.2)
  private readonly observer: ResizeObserver
  /** For everything but arenas, which come with paints of their own. */
  private readonly paints: Paints = mixPaints()
  /** What is written above the exhibit. */
  readonly callouts = new Callouts()
  private shown: { model: Group; paints: Paints; since: number; dice?: { cup: DiceCup; set: DiceSet | null } } | null = null
  private turn = 0
  private isHeld = false
  private isRolling = false
  private readonly quality: QualityLook
  private readonly pacer = new Pacer()
  private stopDrawing: (() => void) | null = null

  constructor(host: HTMLElement, quality: Quality) {
    this.host = host
    this.quality = QUALITY_LOOKS[quality]
    this.renderer = makeRenderer(this.quality, { alpha: true })
    this.room = makeRoomLight(this.renderer)
    this.scene.environment = this.room.texture
    this.scene.environmentIntensity = 0.5
    this.sun.castShadow = true
    this.sun.shadow.mapSize.setScalar(this.quality.shadowMap)
    Object.assign(this.sun.shadow, { radius: 3, normalBias: 0.02, bias: -0.0002 })
    this.scene.add(this.sun)

    const { domElement: canvas } = this.renderer
    canvas.style.touchAction = 'pan-y'
    let grabbedAt: number | null = null
    canvas.addEventListener('pointerdown', ({ pointerId, x }) => {
      canvas.setPointerCapture(pointerId)
      grabbedAt = x
      this.isHeld = true
    })
    canvas.addEventListener('pointermove', ({ x }) => {
      if (grabbedAt === null) return
      this.turn += (x - grabbedAt) * 0.01
      grabbedAt = x
    })
    const letGo = () => {
      grabbedAt = null
      this.isHeld = false
    }
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, letGo)
    host.append(canvas)
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
  }

  /** Returns what the dice are going to show if they are thrown now. The same set again is thrown again. */
  show(exhibit: Exhibit): [number, number] | null {
    if (exhibit.kind !== 'DICE') {
      this.exhibit(exhibit)
      return null
    }
    if (!this.shown?.dice) this.exhibit(exhibit)
    const { cup, set } = this.shown!.dice!
    const isAgain = set === exhibit.choice
    const any = () => 1 + Math.floor(Math.random() * 6)
    // A set that is new here comes with its finest face on top.
    const values: [number, number] = isAgain ? [any(), any()] : [1, 6]
    // Whoever prefers less motion has to ask for it.
    const isThrown = isAgain || !isCalm()
    this.shown!.dice!.set = exhibit.choice
    cup.play(values, exhibit.choice, isThrown ? performance.now() : -Infinity, Math.random)
    return isThrown ? values : null
  }

  dispose(): void {
    this.stopDrawing?.()
    this.observer.disconnect()
    if (this.shown) this.discard(this.shown)
    Object.values(this.paints).forEach(releasePaint)
    this.sun.dispose()
    this.room.dispose()
    closeRenderer(this.renderer)
  }

  private exhibit(exhibit: Exhibit): void {
    const before = this.shown
    const { kind } = exhibit
    const paints = kind === 'ARENA' ? mixPaints(exhibit.choice) : this.paints
    const model = kind === 'ARENA' ? buildBoard(paints, { pixelsPerTile: 128, isTurning: true }) : this.turntable()
    this.shown = { model, paints, since: performance.now() }
    if (exhibit.kind === 'TOKEN') {
      const figure = buildFigure(this.paints, exhibit.choice, CLOSE_UP)
      figure.scale.setScalar(1.25)
      model.add(figure)
    } else if (exhibit.kind === 'DICE') {
      const cup = new DiceCup(softSpot(), { rests: [{ x: -0.36, z: 0.16 }, { x: 0.38, z: -0.1 }], y: 0, flight: 0.4, size: 0.5, mat: 1.96, isLit: true }, this.callouts)
      model.add(cup.root)
      this.shown.dice = { cup, set: null }
    }
    this.scene.add(model)
    this.turn = 0

    const [distance, aim, phi] = SHOTS[kind]
    this.camera.position.setFromSphericalCoords(distance, MathUtils.degToRad(phi), 0)
    this.camera.position.y += aim
    this.camera.lookAt(0, aim, 0)
    const reach = kind === 'ARENA' ? 11 : 1.5
    this.sun.position.set(...SUNS.day).setLength(reach * 2)
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 4 })
    this.sun.shadow.camera.updateProjectionMatrix()

    if (before) {
      before.model.removeFromParent()
      // Only after the new one has been drawn: shaders that nobody uses for a moment would be compiled again.
      this.draw(performance.now())
      this.discard(before)
    }
    this.stopDrawing ??= keepDrawing(this.renderer, (time) => this.frame(time))
  }

  private turntable(): Group {
    const kit = new Kit(CLOSE_UP)
    kit.turned(this.paints.oak, [[0, -0.2], [0.98, -0.2], [1.02, -0.17], [1.02, -0.06], [0.98, 0], [0, 0]], [0, 0, 0], {
      color: '#d9b184',
      sides: 72,
    })
    kit.ring(this.paints.metal, 0.86, 0.012, [0, 0, 0], { color: '#d2a75c', turn: [Math.PI / 2, 0, 0], sides: 72 })
    return kit.build()
  }

  private discard({ model, paints, dice }: NonNullable<Showcase['shown']>): void {
    release(model, Object.values(this.paints))
    dice?.cup.dispose()
    if (paints !== this.paints) Object.values(paints).forEach(releasePaint)
  }

  private frame(time: number): void {
    const now = performance.now()
    const isBusy = this.isHeld || this.isRolling || now - this.shown!.since < ENTRANCE_MS
    const { fps } = this.quality
    if (this.pacer.isDue(time, isBusy ? fps : Math.min(fps, TURNING_FPS))) this.draw(now)
  }

  private draw(now: number): void {
    const { model, since, dice } = this.shown!
    this.isRolling = dice?.cup.animate(now) ?? false
    const t = isCalm() ? 1 : Math.min((now - since) / ENTRANCE_MS, 1)
    // Never with its back to the viewer, unless they turn it around.
    const swing = isCalm() ? 0.35 : Math.sin((now - since) / 1900 + 0.36) * 0.7
    const start = model.userData.yaw ??= model.rotation.y
    model.rotation.y = start + swing + this.turn
    model.position.y = isCalm() ? 0 : JOLT * (dice?.cup.joltAt(now) ?? 0)
    model.scale.setScalar(MathUtils.lerp(0.86, 1, 1 - (1 - t) ** 3))
    const { clientWidth: width, clientHeight: height } = this.host
    this.callouts.place(this.camera, { width, height, top: 0 })
    this.renderer.render(this.scene, this.camera)
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality.pixelRatio))
    this.renderer.setSize(width, height)
    // As much in the picture on a narrow panel as on a wide one.
    this.camera.aspect = width / height
    this.camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(16)) / Math.min(width / height, 1)))
    this.camera.updateProjectionMatrix()
    if (this.shown) this.draw(performance.now())
  }
}
