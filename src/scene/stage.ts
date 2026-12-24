import {
  BackSide,
  DirectionalLight,
  Fog,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PMREMGenerator,
  Raycaster,
  Scene,
  SphereGeometry,
  Spherical,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
  type WebGLRenderTarget,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { GameState } from '../engine/types'
import { buildBoard, FRAME_HALF, TRAY_RADIUS } from './boardBuilder'
import { Kit } from './kit'
import { BOARD_YAW, frameBoard, tileAt, type Framing } from './layout'
import { mixPaints, type Paints } from './paints'
import { Pieces } from './pieces'
import { buildRiver, buildScenery, skyGradient, type Scenery } from './sceneryBuilder'

export type View = 'diamond' | 'close' | 'flat'
export type Light = 'day' | 'dusk'

const { degToRad, lerp, smootherstep } = MathUtils

/** Seen from the front at six o'clock, except for the flat view, which has the edges upright instead. */
const VIEWS: Record<View, { theta: number; phi: number; fov: number }> = {
  diamond: { theta: 0, phi: degToRad(46), fov: 30 },
  // Low enough to have the cities and the sky behind the board.
  close: { theta: 0, phi: degToRad(73), fov: 46 },
  // Straight down, through a long lens: hardly any perspective is left.
  flat: { theta: BOARD_YAW, phi: 0.0005, fov: 14 },
}

const LIGHTS: Record<Light, { sun: string; power: number; from: [number, number, number]; room: number; sky: string[] }> = {
  day: { sun: '#fff3dc', power: 3.4, from: [-11, 17, 9], room: 0.42, sky: ['#d3e8ea', '#a9d6e6', '#7dbbdc'] },
  dusk: { sun: '#ffb469', power: 3.9, from: [-14, 11.5, 8], room: 0.34, sky: ['#f6dfc4', '#f3d2b0', '#c9d5d4'] },
}

const UP = new Vector3(0, 1, 0)
const CORNER = FRAME_HALF * Math.SQRT2
/** What the camera has to show: the corners of the board and the roof at its far end, or one figure with some room on both sides. */
const WHOLE = [[0, 0, CORNER], [CORNER, 0, 0], [0, 0, -CORNER], [-CORNER, 0, 0], [0, 1, -FRAME_HALF * 1.14]].map(([x, y, z]) => new Vector3(x, y, z))
const PART = [[-2.2, 0, 0], [2.2, 0, 0], [0, 1.4, 0]].map(([x, y, z]) => new Vector3(x, y, z))

/** For pictures of what `lookOf` numbers: how far away the camera is, and how high it aims. */
const PORTRAITS = [[2.6, 0.12], [2.4, 0.15], [2.9, 0.22], [3.7, 0.35], [5.1, 0.58]] as const
const PORTRAIT_SIZE = { width: 768, height: 340 }

const FLIGHT_MS = 900
/** The river and the clouds are slow enough for half the usual frames. */
const DRIFT_FRAME_MS = 30
const DRIFT_SHADOW_MS = 300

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
  /** More pixels than this per CSS pixel cost much and show little. */
  private readonly finest: number
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(30, 1, 1, 400)
  private readonly controls: OrbitControls
  private readonly observer: ResizeObserver
  private readonly paints: Paints
  private readonly sun = new DirectionalLight()
  private readonly sky: Mesh<SphereGeometry, MeshBasicMaterial>
  private readonly board: Group
  private readonly pieces: Pieces
  private readonly river = buildRiver()
  private scenery: Scenery | null = null
  private room: WebGLRenderTarget | null = null

  private view: View | null = null
  private shift = { x: 0, y: 0 }
  private flight: { from: Pose; to: Pose; startsAt: number } | null = null
  /** The camera has not been touched since it got to the current view. */
  private isUntouched = true
  private seat = 0

  private isDirty = true
  private wasMoving = false
  private hasOldShadows = true
  private frameAt = 0
  private drawnAt = 0
  private shadedAt = 0

  constructor(host: HTMLElement, clearing: HTMLElement, state: GameState, onSelectTile: (tile: number | null) => void) {
    this.host = host
    this.clearing = clearing
    const isHandheld = matchMedia('(pointer: coarse)').matches
    this.finest = isHandheld ? 1.5 : 2
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    const { domElement: canvas, shadowMap } = this.renderer
    this.renderer.toneMapping = NeutralToneMapping
    // Three.js r182 folded the former PCFSoftShadowMap into this one.
    Object.assign(shadowMap, { enabled: true, type: PCFShadowMap, autoUpdate: false })

    this.paints = mixPaints()
    this.board = buildBoard(this.paints, { pixelsPerTile: isHandheld ? 224 : 384 })
    this.pieces = new Pieces(this.paints, state)
    this.board.add(this.pieces.root)
    this.sky = new Mesh(
      new SphereGeometry(150, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new MeshBasicMaterial({ side: BackSide, fog: false, toneMapped: false, depthWrite: false }),
    )
    // One and the same color, so that nothing shows where the river ends and the sky begins.
    const haze = new Fog(0)
    Object.assign(this.scene, { fog: haze, background: haze.color })
    this.scene.add(this.board, this.river.root, this.sky, this.sun)

    this.sun.castShadow = true
    Object.assign(this.sun.shadow, { radius: 3, normalBias: 0.02, bias: -0.0002 })
    this.sun.shadow.mapSize.setScalar(isHandheld ? 2048 : 4096)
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
    this.controls.addEventListener('change', () => (this.isDirty = true))
    // A click takes hold of the camera, too, but is no reason to stop following the figures.
    let wasUntouched = true
    this.controls.addEventListener('start', () => {
      wasUntouched = this.isUntouched
      this.isUntouched = false
    })
    this.watchClicks(canvas, (tile) => {
      this.isUntouched ||= wasUntouched
      onSelectTile(tile)
    })
    canvas.addEventListener('webglcontextrestored', () => this.lightRoom())
    this.observer = new ResizeObserver(() => this.resize())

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
    lawn.box(this.paints.clay, [16, 0.1, 16], [0, -0.1, 0], { color: '#8fae6a', soft: 0 })
    const studio = lawn.build()
    scene.add(studio)
    Object.assign(scene.fog!, { near: 100, far: 200 })
    renderer.setPixelRatio(1)
    renderer.setSize(width, height, false)
    const pictures = this.pieces.sitesOf(seat).map((site, look) => {
      const [distance, aim] = PORTRAITS[look]
      studio.add(site)
      camera.position.setFromSphericalCoords(distance, degToRad(66), degToRad(24)).setY(camera.position.y + aim)
      camera.lookAt(0, aim, 0)
      renderer.shadowMap.needsUpdate = true
      renderer.render(scene, camera)
      site.removeFromParent()
      // At once, because the canvas is blank again as soon as the browser gets to draw.
      return renderer.domElement.toDataURL('image/webp', 0.9)
    })
    studio.traverse((part) => part instanceof Mesh && part.geometry.dispose())
    studio.removeFromParent()
    for (const child of others) child.visible = true
    this.redraw()
    return pictures
  }

  sync(state: GameState): void {
    this.seat = state.currentPlayerIndex
    this.pieces.sync(state)
    this.redraw()
  }

  select(tile: number | null): void {
    this.pieces.select(tile)
    this.isDirty = true
  }

  /** Flies to one of the views. The first one is there at once. */
  look(view: View): void {
    const isFirst = this.view === null
    this.view = view
    this.isUntouched = true
    const to = this.poseFor(view)
    if (isFirst || matchMedia('(prefers-reduced-motion: reduce)').matches) this.take(to)
    else this.flight = { from: this.currentPose(), to, startsAt: performance.now() }
    this.controls.enabled = !this.flight
    if (!isFirst) return
    this.host.append(this.renderer.domElement)
    this.observer.observe(this.host)
    this.renderer.setAnimationLoop(() => this.frame())
  }

  setLight(light: Light): void {
    const { sun, power, from, room, sky } = LIGHTS[light]
    this.sun.color.set(sun)
    this.sun.intensity = power
    this.sun.position.set(...from).setLength(24)
    this.scene.environmentIntensity = room
    // The haze ends in the color that the sky begins with.
    this.scene.fog!.color.set(sky[0])
    const { material } = this.sky
    material.map?.dispose()
    material.map = skyGradient(sky)
    material.needsUpdate = true
    this.redraw()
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
    const reach = isWanted ? 18 : TRAY_RADIUS + 0.8
    const { camera } = this.sun.shadow
    Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 50 })
    camera.updateProjectionMatrix()
    this.redraw()
  }

  /** Hands back everything that was taken from the graphics card. */
  dispose(): void {
    this.renderer.setAnimationLoop(null)
    this.observer.disconnect()
    this.controls.dispose()
    this.scene.traverse(release)
    Object.values(this.paints).forEach(releasePaint)
    this.sun.dispose()
    this.room?.dispose()
    this.renderer.dispose()
    // A browser allows a few contexts only, and would keep this one until its next clean-up.
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }

  // ---------- The loop ----------

  private frame(): void {
    const now = performance.now()
    const seconds = Math.min((now - this.frameAt) / 1000, 0.1)
    this.frameAt = now
    const isMoving = this.pieces.animate(now)
    // Including the frame in which something has come to rest.
    if (isMoving || this.wasMoving) this.redraw()
    this.wasMoving = isMoving
    if (this.flight) this.fly(this.flight, now)
    else {
      if (this.view === 'close' && this.isUntouched) this.follow(seconds)
      this.controls.update()
    }

    const isDrifting = this.scenery?.root.visible === true && !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!this.isDirty && !(isDrifting && now - this.drawnAt >= DRIFT_FRAME_MS)) return
    if (isDrifting) {
      for (const part of [this.river, this.scenery!]) part.drift(now / 1000)
      if (now - this.shadedAt >= DRIFT_SHADOW_MS) this.hasOldShadows = true
    }
    this.draw(now)
  }

  private draw(now: number): void {
    const { scene, camera, renderer } = this
    // Always beyond the board, however far away a narrow screen moves the camera.
    const near = Math.max(camera.position.length() + 10, 40)
    Object.assign(scene.fog!, { near, far: near + 36 })
    if (this.hasOldShadows) {
      renderer.shadowMap.needsUpdate = true
      this.shadedAt = now
    }
    this.isDirty = this.hasOldShadows = false
    this.drawnAt = now
    // Changes when the page is zoomed or moved to another screen.
    renderer.setPixelRatio(Math.min(devicePixelRatio, this.finest))
    renderer.render(scene, camera)
  }

  /** For whatever changes more than the point of view. */
  private redraw(): void {
    this.isDirty = this.hasOldShadows = true
  }

  /** Soft light from all sides. It only exists on the graphics card, so it has to be made again when that forgets. */
  private lightRoom(): void {
    const generator = new PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.room?.dispose()
    this.room = generator.fromScene(room, 0.04)
    this.scene.environment = this.room.texture
    room.dispose()
    generator.dispose()
    this.redraw()
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.renderer.setSize(width, height)
    if (this.view && this.isUntouched) this.take(this.poseFor(this.view))
    else this.applyLens()
    // Resizing wipes the canvas, so waiting for the next frame would flash.
    this.redraw()
    this.draw(performance.now())
  }

  // ---------- Camera ----------

  private poseFor(view: View): Pose {
    const { theta, phi, fov } = VIEWS[view]
    const { clientWidth: width, clientHeight: height } = this.host
    const [outer, inner] = [this.host.getBoundingClientRect(), this.clearing.getBoundingClientRect()]
    const insets = {
      top: inner.top - outer.top,
      right: outer.right - inner.right,
      bottom: outer.bottom - inner.bottom,
      left: inner.left - outer.left,
    }
    const points = view === 'close' ? PART : WHOLE
    const framing = frameBoard(new PerspectiveCamera(fov), { theta, phi }, points, { width, height }, insets)
    return { theta, phi, fov, ...framing, target: view === 'close' ? this.whereToLook() : new Vector3() }
  }

  /** The figure whose turn it is, or as close to it as leaves some of the world in the picture. */
  private whereToLook(): Vector3 {
    return this.pieces.whereIs(this.seat).setY(0).clampLength(0, 5.4)
  }

  private currentPose(): Pose {
    const { target } = this.controls
    const { theta, phi, radius } = new Spherical().setFromVector3(this.camera.position.clone().sub(target))
    return { theta, phi, distance: radius, fov: this.camera.fov, target: target.clone(), shift: this.shift }
  }

  private take({ theta, phi, distance, fov, target, shift }: Pose): void {
    this.flight = null
    this.controls.enabled = true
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
    this.isDirty = true
  }

  private applyLens(): void {
    const { clientWidth: width, clientHeight: height } = this.host
    this.camera.aspect = width / height
    this.camera.setViewOffset(width, height, -this.shift.x, -this.shift.y, width, height)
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
  private follow(seconds: number): void {
    const { target } = this.controls
    const step = this.whereToLook().sub(target)
    if (step.length() < 0.01) return
    step.multiplyScalar(1 - Math.exp(-3.2 * seconds))
    target.add(step)
    this.camera.position.add(step)
  }

  // ---------- Clicks ----------

  private watchClicks(canvas: HTMLElement, onSelectTile: (tile: number | null) => void): void {
    let from: { x: number; y: number } | null = null
    canvas.addEventListener('pointerdown', ({ isPrimary, button, x, y }) => {
      // A second finger means zooming, not choosing.
      from = isPrimary && button === 0 ? { x, y } : null
    })
    canvas.addEventListener('pointerup', ({ x, y }) => {
      if (from && Math.hypot(x - from.x, y - from.y) < 7) onSelectTile(this.tileUnder(x, y))
      from = null
    })
  }

  /** What stands on a tile counts as the tile. */
  private tileUnder(x: number, y: number): number | null {
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect()
    const raycaster = new Raycaster()
    raycaster.setFromCamera(new Vector2(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2), this.camera)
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

function releasePaint(material: Material): void {
  for (const value of Object.values(material)) if (value instanceof Texture) value.dispose()
  material.dispose()
}

function release(object: Object3D): void {
  if (!(object instanceof Mesh)) return
  object.geometry.dispose()
  releasePaint(object.material)
}
