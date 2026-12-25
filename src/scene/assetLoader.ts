import { Box3, Group, Mesh, Vector3, type MeshStandardMaterial, type Object3D } from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { dropIn } from '../assets/dropIns'
import type { Token } from '../engine/types'
import type { Vec } from './kit'

// Models from public/models/. Each one takes the place of a model that is made here by hand, and none has to be there.

const MODELS = [
  ...['robot', 'cub', 'pho', 'phin', 'dragon', 'cyclo'],
  ...['go-gate', 'parking-pavilion', 'landmark81', 'house-lv1', 'house-lv2', 'hotel-lv3', 'for-sale-sign'],
]
export type ModelName =
  | Lowercase<Token>
  | 'go-gate'
  | 'parking-pavilion'
  | 'landmark81'
  | 'house-lv1'
  | 'house-lv2'
  | 'hotel-lv3'
  | 'for-sale-sign'

/** After that, the game starts without the models that are still on their way. */
const PATIENCE_MS = 8000

const files = new Map<string, Promise<Group | null>>()
/** Those that have arrived: whoever builds the board cannot wait. */
const arrived = new Map<string, Group>()

let reader: Promise<GLTFLoader> | undefined
/** Only downloaded when there is something to read. */
async function makeReader(): Promise<GLTFLoader> {
  const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/loaders/DRACOLoader.js'),
  ])
  return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('./draco/'))
}

async function read(name: string): Promise<Group | null> {
  const url = dropIn(`models/${name}.glb`)
  if (!url) return null
  try {
    const { scene } = await (await (reader ??= makeReader())).loadAsync(url)
    arrived.set(name, scene)
    return scene
  } catch (error) {
    console.warn(`public/models/${name}.glb cannot be read, so the built-in model stays.`, error)
    return null
  }
}

/** Every file is loaded once, however often it is asked for. Null when there is none. */
export function loadModel(name: string): Promise<Group | null> {
  const file = files.get(name) ?? read(name)
  files.set(name, file)
  return file
}

/** To be awaited before anything is built. Never fails. */
export async function loadModels(): Promise<void> {
  await Promise.race([Promise.all(MODELS.map(loadModel)), new Promise((done) => setTimeout(done, PATIENCE_MS))])
}

/** A copy of a model as large as fits into `size`, or null when there is no such file. See `fitted`. */
export function modelOf(name: ModelName, size: Vec, primary: string, reach?: number, footing?: number): Group | null {
  const model = arrived.get(name)
  return model ? fitted(model.clone(), size, primary, reach, footing) : null
}

/** In the default view, a building covers this much of the ground behind it per unit of its height. */
const COVER = 0.65
/** The lowest part of a model, by its height, is what it stands on. */
const FOOT = 0.03

/**
 * Stands `model` on the ground, in the middle. Paints that are called "OwnerTint" get the color `primary`.
 * `reach` is how far from the middle it may cover the ground towards the middle of the board, and `footing` how far
 * from the middle it may touch the ground at all.
 */
export function fitted(model: Object3D, [width, height, depth]: Vec, primary: string, reach = Infinity, footing = Infinity): Group | null {
  const box = new Box3().setFromObject(model)
  if (box.isEmpty()) return null
  const [size, middle] = [box.getSize(new Vector3()), box.getCenter(new Vector3())]
  const point = new Vector3()
  let [covered, stride] = [0, 0]
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return
    const { position } = part.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const { x, y, z } = point.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld)
      covered = Math.max(covered, z - middle.z + COVER * (y - box.min.y))
      if (y <= box.min.y + FOOT * size.y) stride = Math.max(stride, Math.hypot(x - middle.x, z - middle.z))
    }
  })
  const scale = Math.min(width / size.x, height / size.y, depth / size.z, reach / covered, footing / stride)
  const placed = new Group().add(model)
  placed.scale.setScalar(scale)
  placed.position.set(-middle.x * scale, -box.min.y * scale, -middle.z * scale)
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return
    Object.assign(part, { castShadow: true, receiveShadow: true })
    if (!part.material.name.includes('OwnerTint')) return
    const paint: MeshStandardMaterial = part.material.clone()
    paint.color.set(primary)
    part.material = paint
  })
  return new Group().add(placed)
}
