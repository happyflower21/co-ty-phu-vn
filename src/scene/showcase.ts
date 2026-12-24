import { DirectionalLight, Group, MathUtils, PerspectiveCamera, Scene, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import type { DiceSet, Token } from '../engine/types'
import { buildBoard } from './boardBuilder'
import { Kit } from './kit'
import { DIE_TURNS } from './layout'
import { buildDice, buildFigure, DIE_SIZE, dressDice } from './modelsBuilder'
import { mixPaints, type Paints } from './paints'
import type { Arena } from './print'
import { closeRenderer, isCalm, makeRenderer, makeRoomLight, release, releasePaint } from './studio'

export type Exhibit = { kind: 'TOKEN'; choice: Token } | { kind: 'DICE'; choice: DiceSet } | { kind: 'ARENA'; choice: Arena }

/** Distance, height of the camera's aim, and how steeply it looks down in degrees from above. */
const SHOTS: Record<Exhibit['kind'], readonly [distance: number, aim: number, phi: number]> = {
  TOKEN: [3.8, 0.34, 68],
  DICE: [3.7, 0.12, 58],
  ARENA: [37, -0.6, 47],
}
const ENTRANCE_MS = 380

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
  private shown: { model: Group; paints: Paints; since: number } | null = null
  private turn = 0

  constructor(host: HTMLElement) {
    this.host = host
    this.renderer = makeRenderer({ alpha: true })
    this.room = makeRoomLight(this.renderer)
    this.scene.environment = this.room.texture
    this.scene.environmentIntensity = 0.5
    this.sun.castShadow = true
    this.sun.shadow.mapSize.setScalar(2048)
    Object.assign(this.sun.shadow, { radius: 3, normalBias: 0.02, bias: -0.0002 })
    this.scene.add(this.sun)

    const { domElement: canvas } = this.renderer
    canvas.style.touchAction = 'pan-y'
    let grabbedAt: number | null = null
    canvas.addEventListener('pointerdown', ({ pointerId, x }) => {
      canvas.setPointerCapture(pointerId)
      grabbedAt = x
    })
    canvas.addEventListener('pointermove', ({ x }) => {
      if (grabbedAt === null) return
      this.turn += (x - grabbedAt) * 0.01
      grabbedAt = x
    })
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => (grabbedAt = null))
    host.append(canvas)
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
  }

  show(exhibit: Exhibit): void {
    const before = this.shown
    const { kind } = exhibit
    const paints = kind === 'ARENA' ? mixPaints(exhibit.choice) : this.paints
    const model = kind === 'ARENA' ? buildBoard(paints, { pixelsPerTile: 128 }) : this.onTurntable(exhibit)
    this.scene.add(model)
    this.shown = { model, paints, since: performance.now() }
    this.turn = 0

    const [distance, aim, phi] = SHOTS[kind]
    this.camera.position.setFromSphericalCoords(distance, MathUtils.degToRad(phi), 0)
    this.camera.position.y += aim
    this.camera.lookAt(0, aim, 0)
    const reach = kind === 'ARENA' ? 11 : 1.5
    this.sun.position.set(-11, 17, 9).setLength(reach * 2)
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 4 })
    this.sun.shadow.camera.updateProjectionMatrix()

    if (before) {
      before.model.removeFromParent()
      // Only after the new one has been drawn: shaders that nobody uses for a moment would be compiled again.
      this.draw(performance.now())
      this.discard(before)
    }
    this.renderer.setAnimationLoop(() => this.draw(performance.now()))
  }

  dispose(): void {
    this.observer.disconnect()
    if (this.shown) this.discard(this.shown)
    Object.values(this.paints).forEach(releasePaint)
    this.sun.dispose()
    this.room.dispose()
    closeRenderer(this.renderer)
  }

  private onTurntable(exhibit: Exclude<Exhibit, { kind: 'ARENA' }>): Group {
    const kit = new Kit()
    kit.turned(this.paints.oak, [[0, -0.2], [0.98, -0.2], [1.02, -0.17], [1.02, -0.06], [0.98, 0], [0, 0]], [0, 0, 0], {
      color: '#d9b184',
      sides: 72,
    })
    kit.ring(this.paints.metal, 0.86, 0.012, [0, 0, 0], { color: '#d2a75c', turn: [Math.PI / 2, 0, 0], sides: 72 })
    const model = kit.build()
    if (exhibit.kind === 'TOKEN') {
      const figure = buildFigure(this.paints, exhibit.choice)
      figure.scale.setScalar(1.25)
      return model.add(figure)
    }
    const dice = buildDice()
    dressDice(dice, exhibit.choice)
    for (const [i, die] of dice.entries()) {
      const [x, z] = DIE_TURNS[i === 0 ? 1 : 6]
      const stand = new Group()
      die.rotation.set(x, 0, z)
      stand.add(die)
      stand.position.set(i === 0 ? -0.36 : 0.38, DIE_SIZE / 2, i === 0 ? 0.16 : -0.1)
      stand.rotation.y = i === 0 ? 0.5 : -0.3
      model.add(stand)
    }
    return model
  }

  private discard({ model, paints }: NonNullable<Showcase['shown']>): void {
    release(model, Object.values(this.paints))
    if (paints !== this.paints) Object.values(paints).forEach(releasePaint)
  }

  private draw(now: number): void {
    const { model, since } = this.shown!
    const t = isCalm() ? 1 : Math.min((now - since) / ENTRANCE_MS, 1)
    // Never with its back to the viewer, unless they turn it around.
    const swing = isCalm() ? 0.35 : Math.sin((now - since) / 1900 + 0.36) * 0.7
    const start = model.userData.yaw ??= model.rotation.y
    model.rotation.y = start + swing + this.turn
    model.scale.setScalar(MathUtils.lerp(0.86, 1, 1 - (1 - t) ** 3))
    this.renderer.render(this.scene, this.camera)
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.setSize(width, height)
    // As much in the picture on a narrow panel as on a wide one.
    this.camera.aspect = width / height
    this.camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(16)) / Math.min(width / height, 1)))
    this.camera.updateProjectionMatrix()
    if (this.shown) this.draw(performance.now())
  }
}
