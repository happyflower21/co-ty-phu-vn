import {
  BackSide,
  DirectionalLight,
  Fog,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MOUSE,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  SphereGeometry,
  Spherical,
  TOUCH,
  Vector2,
  Vector3,
  type Object3D,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { GameState } from '../engine/types'
import { clockText, ENDING_SEC, matchSeconds, SKIPPING_RATE } from '../network/pace'
import { buildBoard, FRAME_HALF, SEA_Y, TRAY_RADIUS } from './boardBuilder'
import type { Callouts } from './callouts'
import { Kit, SUNS, type Vec } from './kit'
import { BOARD_YAW, CLOCK, frameBoard, tileAt, type Framing } from './layout'
import { buildClock } from './modelsBuilder'
import { mixPaints, type Paints } from './paints'
import type { Arena, Picks } from './print'
import { Pieces } from './pieces'
import { Pacer, QUALITY_LOOKS, type Quality, type QualityLook } from './quality'
import { renderStats } from './renderStats'
import { buildRiver, buildScenery, skyGradient, type Scenery } from './sceneryBuilder'
import { lightIn } from './sellPropertyHighlight'
import { UNSEEN } from './stillLife'
import { closeRenderer, isCalm, keepDrawing, makeRenderer, makeRoomLight, release, releasePaint } from './studio'

export type View = 'diamond' | 'close' | 'flat'
export type Light = 'day' | 'dusk'

const { degToRad, lerp, smootherstep } = MathUtils

/** Seen from the front at six o'clock, except for the flat view, which has the edges upright instead. */
export const VIEWS: Record<View | 'chase', { theta: number; phi: number; fov: number }> = {
  diamond: { theta: 0, phi: degToRad(46), fov: 30 },
  // The same board from nearer by, along with whoever is walking.
  chase: { theta: 0, phi: degToRad(51), fov: 30 },
  // Low enough to have the cities and the sky behind the board.
  close: { theta: 0, phi: degToRad(73), fov: 46 },
  // Straight down, through a long lens: hardly any perspective is left.
  flat: { theta: BOARD_YAW, phi: 0.0005, fov: 14 },
}

const LIGHTS: Record<Light, { sun: string; power: number; from: Vec; room: number; sky: string[] }> = {
  day: { sun: '#fff3dc', power: 3.4, from: SUNS.day, room: 0.42, sky: ['#d3e8ea', '#a9d6e6', '#7dbbdc'] },
  dusk: { sun: '#ffb469', power: 3.9, from: SUNS.dusk, room: 0.34, sky: ['#f6dfc4', '#f3d2b0', '#c9d5d4'] },
}

const UP = new Vector3(0, 1, 0)
const CORNER = FRAME_HALF * Math.SQRT2
const points = (...places: [number, number, number][]) => places.map((place) => new Vector3(...place))
/**
 * What the camera has to show: the corners of the board and the roof at its far end, or a figure with
 * some room around it. Going along, there is more of it below, where the button for the next move is.
 */
const WHOLE = points([0, 0, CORNER], [CORNER, 0, 0], [0, 0, -CORNER], [-CORNER, 0, 0], [0, 1, -FRAME_HALF * 1.14])
const FRAMED: Record<View | 'chase', Vector3[]> = {
  diamond: WHOLE,
  flat: WHOLE,
  close: points([-2.2, 0, 0], [2.2, 0, 0], [0, 1.4, 0]),
  chase: points([-4.6, 0, 0], [4.6, 0, 0], [0, 1.4, -2], [0, 0, 4.6]),
}

/** For pictures of what `lookOf` numbers: how far away the camera is, and how high it aims. */
const PORTRAITS = [[1.9, 0.14], [1.7, 0.16], [1.95, 0.2], [2.25, 0.25], [2.15, 0.27]] as const
/** As wide as the widest place for them. Narrower ones cut off some of the lawn at the sides. */
const PORTRAIT_SIZE = { width: 1088, height: 340 }

const FLIGHT_MS = 900
/** How long the camera stays after the last thing to see up close, and after the viewer has let go of the board. */
const LINGER_MS = 900
const RETURN_MS = 1200
/** Pixels: just enough to feel the weight of the dice. */
const JOLT = 5
/** How long after the last movement only the river and the clouds are left, which are slow enough for fewer frames. */
const REST_MS = 1500

/** All that the camera's position, lens and sliding of the picture depend on. */
interface Pose extends Framing {
  theta: number
  phi: number
  fov: number
  target: Vector3
}

/**
 * The scene on the screen: renderer, light, camera, and the one loop that keeps them going. Plain
 * three.js, so that React only has to pass on what has changed.
 */
export class Stage {
  /** Settles when everything can be drawn without a hitch. Nothing appears before the first `look`. */
  readonly ready: Promise<unknown>
  private readonly host: HTMLElement
  /** The part of the screen that no panel covers. */
  private readonly clearing: HTMLElement
  private readonly renderer: WebGLRenderer
  private quality: QualityLook
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(30, 1, 1, 400)
  private readonly controls: OrbitControls
  private readonly observer: ResizeObserver
  private readonly paints: Paints
  private readonly sun = new DirectionalLight()
  private readonly sky: Mesh<SphereGeometry, MeshBasicMaterial>
  private readonly board: Group
  private readonly pieces: Pieces
  private readonly clock: ReturnType<typeof buildClock>
  private match: Record<'startedAt' | 'limitSec' | 'stoppedAt', number | null> = { startedAt: null, limitSec: null, stoppedAt: null }
  private secondsShown = -1
  private readonly river = buildRiver()
  private scenery: Scenery | null = null
  private room: WebGLRenderTarget | null = null

  private view: View | null = null
  private shift = { x: 0, y: 0 }
  /** What dice that hit the table add to it. */
  private jolt = 0
  private flight: { from: Pose; to: Pose; startsAt: number } | null = null
  /** The camera has not been touched since it got to the current view. */
  private isUntouched = true
  private isHeld = false
  /** Glides after the figure to look at. */
  private readonly focus = new Vector3()
  private seat = 0
  private light: Light = 'day'
  /** How far the light is down, for a choice between tiles. */
  private shade = 0
  private isPicking = false
  /** Where the mouse is and has not been looked at yet. */
  private pointedAt: { x: number; y: number } | null = null

  private hasAutoCamera = true
  /** CHASE: along with `walker`, away from the chosen view. LOOSE: the viewer has cut a flight or a chase short. */
  private mode: 'HOME' | 'CHASE' | 'LOOSE' = 'HOME'
  /** When to go back to the chosen view. */
  private homeAt = Infinity
  private walker = 0
  private wasWalking = false
  /** The figure on turn is still moving, or its player is deciding about the tile below it. */
  private isOnSpot = false

  /** What moves goes by a clock of its own, which runs faster while a bot plays at a higher speed. */
  private pace = { rate: 1, since: 0, time: 0 }

  private isDirty = true
  private wasMoving = false
  private hasOldShadows = true
  private frameAt = 0
  private readonly pacer = new Pacer()
  /** When something last moved that the eye follows. */
  private stirredAt = -Infinity
  private stopDrawing: (() => void) | null = null

  constructor(
    host: HTMLElement,
    clearing: HTMLElement,
    state: GameState,
    arena: Arena,
    quality: Quality,
    onSelectTile: (tile: number | null) => void,
  ) {
    this.host = host
    this.clearing = clearing
    this.quality = QUALITY_LOOKS[quality]
    this.renderer = makeRenderer(this.quality)
    renderStats.read = () => {
      const { render, memory } = this.renderer.info
      return { calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures, frames: render.frame }
    }
    const { domElement: canvas, shadowMap } = this.renderer
    shadowMap.autoUpdate = false

    this.paints = mixPaints(arena)
    const pixelsPerTile = matchMedia('(pointer: coarse)').matches ? 224 : 384
    this.board = buildBoard(this.paints, { pixelsPerTile })
    this.pieces = new Pieces(this.paints, state, pixelsPerTile)
    this.board.add(this.pieces.root)
    this.clock = buildClock(this.paints)
    this.clock.root.position.set(CLOCK.x, SEA_Y, CLOCK.z)
    this.sky = new Mesh(
      new SphereGeometry(150, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new MeshBasicMaterial({ side: BackSide, fog: false, toneMapped: false, depthWrite: false }),
    )
    // One and the same color, so that nothing shows where the river ends and the sky begins.
    const haze = new Fog(0)
    Object.assign(this.scene, { fog: haze, background: haze.color })
    this.scene.add(this.board, this.clock.root, this.river.root, this.sky, this.sun)

    this.sun.castShadow = true
    this.setQuality(quality)
    this.lightRoom()

    this.controls = new OrbitControls(this.camera, canvas)
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.09,
      // Never level with the table, let alone below it, and never with the back to the cities.
      maxPolarAngle: degToRad(76),
      minAzimuthAngle: degToRad(-80),
      maxAzimuthAngle: degToRad(80),
      screenSpacePanning: false,
      maxTargetRadius: 6,
      minDistance: 7,
    })
    this.controls.addEventListener('change', () => this.stir())
    this.watchHands(canvas, onSelectTile)
    canvas.addEventListener('webglcontextrestored', () => this.lightRoom())
    this.observer = new ResizeObserver((changes) =>
      changes.some(({ target }) => target === host) ? this.resize() : this.makeRoom(),
    )

    this.setLight('day')
    // Left to the first drawing, the shaders would be compiled one after another while the page stands still.
    this.ready = this.renderer.compileAsync(this.scene, this.camera)
  }

  /** Pictures of all that can stand on a street, in the color of a seat. To be taken before the first `look`. */
  takePortraits(seat: number): string[] {
    const { scene, renderer } = this
    const { width, height } = PORTRAIT_SIZE
    const camera = new PerspectiveCamera(22, width / height, 0.5, 40)
    const others = scene.children.filter((child) => child !== this.sun && child.visible)
    for (const child of others) child.visible = false
    const lawn = new Kit()
    lawn.box(this.paints.clay, [28, 0.1, 28], [0, -0.1, 0], { color: '#8fae6a', soft: 0 })
    const studio = lawn.build()
    scene.add(studio)
    Object.assign(scene.fog!, { near: 100, far: 200 })
    // The whole shadow map for a single house, so that there is even shade under the eaves.
    const { shadow } = this.sun
    const [{ left, right, top, bottom }, { bias, normalBias }] = [shadow.camera, shadow]
    Object.assign(shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 }).updateProjectionMatrix()
    Object.assign(shadow, { bias: -0.0001, normalBias: 0.005 })
    renderer.setPixelRatio(1)
    renderer.setSize(width, height, false)
    const pictures = this.pieces.sitesOf(seat).map((site, look) => {
      const [distance, aim] = PORTRAITS[look]
      studio.add(site)
      camera.position.setFromSphericalCoords(distance, degToRad(66), degToRad(24)).setY(camera.position.y + aim)
      camera.lookAt(0, aim, 0)
      renderer.shadowMap.needsUpdate = true
      renderer.render(scene, camera)
      site.visible = false
      // At once, because the canvas is blank again as soon as the browser gets to draw.
      return renderer.domElement.toDataURL('image/webp', 0.9)
    })
    studio.traverse((part) => part instanceof Mesh && part.geometry.dispose())
    studio.removeFromParent()
    for (const child of others) child.visible = true
    Object.assign(shadow.camera, { left, right, top, bottom }).updateProjectionMatrix()
    Object.assign(shadow, { bias, normalBias })
    this.redraw()
    return pictures
  }

  /** `rate`: how many times as fast as usual the way to this state is to be shown. */
  sync(state: GameState, rate: number): void {
    if (rate !== this.pace.rate) this.pace = { rate, since: performance.now(), time: this.now() }
    this.seat = state.currentPlayerIndex
    this.isOnSpot = state.phase === 'MOVING' || ['BUY', 'UPGRADE', 'BUYOUT'].includes(state.choice ?? '')
    this.pieces.sync(state, this.now())
    this.redraw()
  }

  private now(real = performance.now()): number {
    const { rate, since, time } = this.pace
    return time + (real - since) * rate
  }

  /** Turns the light down on everything but these tiles. To be told after every `sync`. */
  pick(picks: Picks | null): void {
    this.isPicking = picks !== null
    this.pieces.pick(picks, this.now())
    this.renderer.domElement.style.cursor = ''
    this.redraw()
  }

  /** The tile whose price is pointed at, for what lies above the canvas keeps the mouse from it. */
  point(tile: number | null): void {
    this.pointedAt = null
    this.pieces.highlight.hover(tile)
    this.stir()
  }

  /** What is to be written above the board. */
  get callouts(): Callouts {
    return this.pieces.callouts
  }

  /** Without a start, the clock stands still, and from `stoppedAt` on. */
  setClock(startedAt: number | null, limitSec: number | null, stoppedAt: number | null): void {
    this.match = { startedAt, limitSec, stoppedAt }
    if (this.secondsShown < 0) this.showTime(limitSec ?? 0)
  }

  select(tile: number | null): void {
    this.pieces.select(tile)
    this.isDirty = true
  }

  /** Flies to one of the views. The first one is there at once. */
  look(view: View): void {
    const isFirst = this.view === null
    this.view = view
    this.mode = 'HOME'
    // From straight above, there is nothing to turn, but a lot to slide along.
    this.controls.touches.ONE = view === 'flat' ? TOUCH.PAN : TOUCH.ROTATE
    this.controls.mouseButtons.LEFT = view === 'flat' ? MOUSE.PAN : MOUSE.ROTATE
    if (isFirst) this.focus.copy(this.whereToLook())
    if (isFirst || isCalm()) this.take(this.poseFor(view))
    else this.flyTo(view)
    if (!isFirst) return
    this.host.append(this.renderer.domElement)
    this.observer.observe(this.host)
    this.observer.observe(this.clearing)
    this.stopDrawing = keepDrawing(this.renderer, (time) => this.frame(time))
  }

  setQuality(quality: Quality): void {
    this.quality = QUALITY_LOOKS[quality]
    const { shadowMap } = this.quality
    this.sun.shadow.mapSize.setScalar(shadowMap)
    // As soft on the table at every level: a coarse map is soft enough by itself, but needs more room above the ground.
    Object.assign(this.sun.shadow, { radius: Math.max(shadowMap / 1024, 1), normalBias: shadowMap < 1024 ? 0.05 : 0.03, bias: -0.0004 })
    this.redraw()
  }

  /** Whether the camera leaves the whole board by itself to go along with whoever is walking. */
  setAutoCamera(isOn: boolean): void {
    this.hasAutoCamera = isOn
    if (!isOn && this.mode === 'CHASE') this.homeAt = 0
  }

  setLight(light: Light): void {
    const { sun, from, sky } = LIGHTS[light]
    this.light = light
    this.sun.color.set(sun)
    this.sun.position.set(...from).setLength(24)
    this.dim()
    // The haze ends in the color that the sky begins with.
    this.scene.fog!.color.set(sky[0])
    const { material } = this.sky
    material.map?.dispose()
    material.map = skyGradient(sky)
    material.needsUpdate = true
    this.redraw()
  }

  private dim(): void {
    const { power, room } = LIGHTS[this.light]
    const left = lightIn(this.shade)
    this.sun.intensity = power * left
    this.scene.environmentIntensity = room * left
    this.sky.material.color.setScalar(left)
    this.isDirty = true
  }

  /** The cities are only built when they are wanted for the first time. */
  setScenery(isWanted: boolean): void {
    if (isWanted && !this.scenery) {
      this.scenery = buildScenery(this.paints)
      this.scenery.drift(performance.now() / 1000)
      this.scene.add(this.scenery.root)
    }
    if (this.scenery) this.scenery.root.visible = isWanted
    // Shadows are sharper the smaller the area is that shares the shadow map.
    const reach = isWanted ? 15.5 : TRAY_RADIUS + 0.8
    const { camera } = this.sun.shadow
    Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 50 })
    camera.updateProjectionMatrix()
    this.redraw()
  }

  /** Hands back everything that was taken from the graphics card. */
  dispose(): void {
    renderStats.read = null
    this.stopDrawing?.()
    this.observer.disconnect()
    this.controls.dispose()
    release(this.scene)
    Object.values(this.paints).forEach(releasePaint)
    this.sun.dispose()
    this.room?.dispose()
    closeRenderer(this.renderer)
  }

  // ---------- The loop ----------

  private frame(time: number): void {
    const real = performance.now()
    const { fps, restFps } = this.quality
    if (!this.pacer.isDue(time, real - this.stirredAt < REST_MS ? fps : restFps)) return
    const now = this.now(real)
    const seconds = Math.min((now - this.frameAt) / 1000, 0.1)
    this.frameAt = now
    const isMoving = this.pieces.animate(now)
    // Including the frame in which something has come to rest.
    if (isMoving || this.wasMoving) this.redraw()
    this.wasMoving = isMoving
    const { highlight } = this.pieces
    // None of it throws a shadow.
    if (highlight.animate(now)) this.isDirty = true
    if (highlight.shade !== this.shade) {
      this.shade = highlight.shade
      this.dim()
    }
    if (this.isPicking && this.pointedAt) {
      const { x, y } = this.pointedAt
      this.renderer.domElement.style.cursor = highlight.hover(this.tileUnder(x, y)) ? 'pointer' : ''
      this.pointedAt = null
    }
    const jolt = isCalm() ? 0 : this.pieces.cup.joltAt(now) * JOLT
    if (jolt !== this.jolt) {
      this.jolt = jolt
      this.applyLens()
    }
    const { startedAt, limitSec, stoppedAt } = this.match
    if (startedAt !== null) this.showTime(matchSeconds(startedAt, limitSec, stoppedAt ?? Date.now()))
    this.focus.lerp(this.whereToLook(), 1 - Math.exp(-3.2 * seconds))
    this.steer(now)
    if (this.flight) this.fly(this.flight, now)
    else {
      if (this.mode === 'CHASE' || (this.view === 'close' && this.isUntouched)) this.follow()
      this.controls.update()
    }

    const { clientWidth: width, clientHeight: height } = this.host
    this.callouts.place(this.camera, { width, height, top: this.clearing.getBoundingClientRect().top - 2 })

    if (this.scenery?.root.visible && !isCalm()) for (const part of [this.river, this.scenery]) part.drift(real / 1000)
    else if (!this.isDirty) return
    this.draw()
  }

  private draw(): void {
    const { scene, camera, renderer } = this
    // Always beyond the board, however far away a narrow screen moves the camera.
    const near = Math.max(camera.position.length() + 10, 40)
    Object.assign(scene.fog!, { near, far: near + 36 })
    if (this.hasOldShadows) renderer.shadowMap.needsUpdate = true
    this.isDirty = this.hasOldShadows = false
    // Changes when the page is zoomed or moved to another screen.
    renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality.pixelRatio))
    renderer.render(scene, camera)
  }

  private showTime(seconds: number): void {
    if (seconds === this.secondsShown) return
    this.secondsShown = seconds
    const { limitSec } = this.match
    if (limitSec === null) this.clock.write(clockText(seconds), false, 'SINH TỒN')
    else this.clock.write(clockText(seconds), seconds < ENDING_SEC)
    this.isDirty = true
  }

  /** For whatever changes more than the point of view. */
  private redraw(): void {
    this.stir()
    this.hasOldShadows = true
  }

  /** Something moves, and is to be seen doing so without a hitch. */
  private stir(): void {
    this.isDirty = true
    this.stirredAt = performance.now()
  }

  private lightRoom(): void {
    this.room?.dispose()
    this.room = makeRoomLight(this.renderer)
    this.scene.environment = this.room.texture
    this.redraw()
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.renderer.setSize(width, height)
    if (this.view && this.isUntouched) this.take(this.poseFor(this.mode === 'CHASE' ? 'chase' : this.view))
    else this.applyLens()
    // Resizing wipes the canvas, so waiting for the next frame would flash.
    this.redraw()
    this.draw()
  }

  /** A panel has opened or closed, so another part of the screen is left for the board. */
  private makeRoom(): void {
    if (!this.view || !this.isUntouched) return
    const view = this.mode === 'CHASE' ? 'chase' : this.view
    if (isCalm()) this.take(this.poseFor(view))
    else this.flyTo(view)
  }

  // ---------- Camera ----------

  private poseFor(view: View | 'chase'): Pose {
    const { theta, phi, fov } = VIEWS[view]
    const { clientWidth: width, clientHeight: height } = this.host
    const [outer, inner] = [this.host.getBoundingClientRect(), this.clearing.getBoundingClientRect()]
    const insets = {
      top: inner.top - outer.top,
      right: outer.right - inner.right,
      bottom: outer.bottom - inner.bottom,
      left: inner.left - outer.left,
    }
    const framing = frameBoard(new PerspectiveCamera(fov), { theta, phi }, FRAMED[view], { width, height }, insets)
    // Near by, the figure goes on while the camera is still on its way to it.
    return { theta, phi, fov, ...framing, target: FRAMED[view] === WHOLE ? new Vector3() : this.focus }
  }

  /** The figure whose turn it is, or as close to it as leaves some of the world in the picture. */
  private whereToLook(): Vector3 {
    return this.pieces.whereIs(this.mode === 'CHASE' ? this.walker : this.seat).setY(0).clampLength(0, 5.4)
  }

  /** Decides where the camera goes by itself. */
  private steer(now: number): void {
    const departure = this.pieces.departureOf(this.mode === 'CHASE' ? this.walker : this.seat)
    const isWalking = departure <= now
    const isStarting = isWalking && !this.wasWalking
    this.wasWalking = isWalking
    if (isStarting && this.hasAutoCamera && this.pace.rate < SKIPPING_RATE && this.view === 'diamond' && !this.isHeld && !isCalm()) {
      this.walker = this.mode === 'CHASE' ? this.walker : this.seat
      this.mode = 'CHASE'
      this.homeAt = Infinity
      // Everybody gets to read the sum first.
      return this.flyTo('chase', Math.max(now, this.pieces.cup.readAt))
    }
    // Whoever looks for a tile has to see all of them.
    if (this.mode === 'CHASE' && (!this.isOnSpot || this.isPicking) && departure === Infinity) {
      this.homeAt = Math.min(this.homeAt, now + LINGER_MS)
    }
    if (this.mode !== 'HOME' && now >= this.homeAt) this.look(this.view!)
  }

  private flyTo(view: View | 'chase', startsAt = this.now()): void {
    // What is left of the viewer's last push would otherwise go on after the landing.
    this.controls.enableDamping = false
    this.controls.update()
    this.controls.enableDamping = true
    this.isUntouched = true
    this.flight = { from: this.currentPose(), to: this.poseFor(view), startsAt }
  }

  private currentPose(): Pose {
    const { target } = this.controls
    const { theta, phi, radius } = new Spherical().setFromVector3(this.camera.position.clone().sub(target))
    return { theta, phi, distance: radius, fov: this.camera.fov, target: target.clone(), shift: this.shift }
  }

  private take({ theta, phi, distance, fov, target, shift }: Pose): void {
    this.flight = null
    this.isUntouched = true
    this.place(theta, phi, distance, target)
    this.shift = shift
    this.camera.fov = fov
    this.applyLens()
    this.controls.maxDistance = Math.max(distance * 1.35, 40)
  }

  private place(theta: number, phi: number, distance: number, target: Vector3): void {
    this.camera.position.setFromSphericalCoords(distance, phi, theta).add(target)
    this.camera.lookAt(target)
    this.controls.target.copy(target)
    this.stir()
  }

  private applyLens(): void {
    const { clientWidth: width, clientHeight: height } = this.host
    this.camera.aspect = width / height
    this.camera.setViewOffset(width, height, -this.shift.x, -this.shift.y - this.jolt, width, height)
    this.isDirty = true
  }

  private fly({ from, to, startsAt }: NonNullable<Stage['flight']>, now: number): void {
    const t = smootherstep((now - startsAt) / FLIGHT_MS, 0, 1)
    if (t >= 1) return this.take(to)
    const mix = (key: 'theta' | 'phi' | 'distance' | 'fov') => lerp(from[key], to[key], t)
    this.place(mix('theta'), mix('phi'), mix('distance'), from.target.clone().lerp(to.target, t))
    this.shift = { x: lerp(from.shift.x, to.shift.x, t), y: lerp(from.shift.y, to.shift.y, t) }
    this.camera.fov = mix('fov')
    this.applyLens()
  }

  /** Keeps up with whoever is walking. */
  private follow(): void {
    const { target } = this.controls
    const step = this.focus.clone().sub(target)
    if (step.length() < 0.001) return
    target.add(step)
    this.camera.position.add(step)
  }

  // ---------- Hands ----------

  /** The viewer turns, moves or zooms the board. */
  private takeOver(): void {
    if (this.flight || this.mode === 'CHASE') this.mode = 'LOOSE'
    this.flight = null
    this.isUntouched = false
    this.isHeld = true
    this.homeAt = Infinity
  }

  private letGo(): void {
    this.isHeld = false
    if (this.mode === 'LOOSE') this.homeAt = this.now() + RETURN_MS
  }

  /** Tells clicks from gestures: OrbitControls takes hold of the camera for both. */
  private watchHands(canvas: HTMLElement, onSelectTile: (tile: number | null) => void): void {
    const fingers = new Set<number>()
    let from = { x: 0, y: 0 }
    let mayBeClick = false
    canvas.addEventListener('pointerdown', ({ pointerId, isPrimary, button, x, y }) => {
      fingers.add(pointerId)
      from = { x, y }
      mayBeClick = isPrimary && button === 0
      // A second finger means zooming, not choosing.
      if (!isPrimary) this.takeOver()
    })
    canvas.addEventListener('pointermove', ({ pointerId, x, y }) => {
      if (this.isHeld || !fingers.has(pointerId) || Math.hypot(x - from.x, y - from.y) < 7) return
      mayBeClick = false
      this.takeOver()
    })
    const lift = ({ pointerId, type, x, y }: PointerEvent) => {
      fingers.delete(pointerId)
      if (mayBeClick && type === 'pointerup') onSelectTile(this.tileUnder(x, y))
      mayBeClick = false
      if (this.isHeld && fingers.size === 0) this.letGo()
    }
    canvas.addEventListener('pointerup', lift)
    canvas.addEventListener('pointercancel', lift)
    canvas.addEventListener('pointermove', ({ pointerType, buttons, x, y }) => {
      if (pointerType !== 'mouse' || buttons > 0) return
      this.pointedAt = { x, y }
      if (this.isPicking) this.stir()
    })
    canvas.addEventListener('pointerleave', () => this.point(null))
    canvas.addEventListener('wheel', () => {
      this.takeOver()
      if (fingers.size === 0) this.letGo()
    }, { passive: true })
  }

  /** What stands on a tile counts as the tile. */
  private tileUnder(x: number, y: number): number | null {
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect()
    const raycaster = new Raycaster()
    raycaster.setFromCamera(new Vector2(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2), this.camera)
    raycaster.layers.enable(UNSEEN)
    const standing: Object3D[] = []
    this.board.traverseVisible((object) => {
      if (object.userData.tile !== undefined) standing.push(object)
    })
    const [hit] = raycaster.intersectObjects(standing)
    for (let object: Object3D | null = hit?.object; object; object = object.parent) {
      if (object.userData.tile !== undefined) return object.userData.tile
    }
    const point = raycaster.ray.intersectPlane(new Plane(UP), new Vector3())
    return point && tileAt(this.board.worldToLocal(point))
  }
}
