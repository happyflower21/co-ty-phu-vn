import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fitted, loadModel, loadModels, modelOf } from '../assetLoader'

/** What the server has, and how often it has been asked. */
const server = vi.hoisted(() => ({ files: new Map<string, unknown>(), asked: [] as string[] }))
vi.mock(import('../../assets/dropIns'), async (importOriginal) => ({
  ...(await importOriginal()),
  dropIn: (path) => (server.files.has(path) ? path : null),
}))
vi.mock('three/addons/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    setDRACOLoader = () => this
    loadAsync = async (url: string) => {
      server.asked.push(url)
      const scene = server.files.get(url)
      if (scene instanceof Error) throw scene
      return { scene }
    }
  },
}))

const block = (name: string, size: [number, number, number], at: [number, number, number]) => {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({ name, color: '#ffffff' }))
  mesh.position.set(...at)
  return mesh
}
const paintsOf = (model: Group) => {
  const paints: Record<string, string> = {}
  model.traverse((part) => part instanceof Mesh && (paints[part.material.name] = `#${part.material.color.getHexString()}`))
  return paints
}

afterEach(() => vi.restoreAllMocks())

describe('a model from a file', () => {
  it('is made to fit, stands on the ground in the middle, and throws shadows', () => {
    const model = fitted(new Group().add(block('wall', [40, 100, 20], [300, 70, -5])), [0.5, 0.6, 0.3], '#c9332b')!
    const { min, max } = new Box3().setFromObject(model)
    // The height is what it runs into first.
    expect(min.toArray().map((n) => +n.toFixed(4) || 0)).toEqual([-0.12, 0, -0.06])
    expect(max.toArray().map((n) => +n.toFixed(4))).toEqual([0.12, 0.6, 0.06])
    model.traverse((part) => part instanceof Mesh && expect([part.castShadow, part.receiveShadow]).toEqual([true, true]))
  })

  it('may only touch the ground where there is some for it, but be wider further up', () => {
    const widthOf = (...parts: Mesh[]) => new Box3().setFromObject(fitted(new Group().add(...parts), [0.6, 0.9, 0.6], '#ffffff', Infinity, 0.2)!).getSize(new Vector3()).x
    const [foot, hat] = [block('foot', [3, 6, 4], [7, 3, 0]), block('hat', [10, 1, 10], [7, 6.5, 0])]
    // Half of the diagonal of the foot is 2.5.
    expect(widthOf(foot)).toBeCloseTo((3 * 0.2) / 2.5)
    expect(widthOf(foot, hat)).toBeCloseTo(0.6)
  })

  it('wears the color of its owner only where it is meant to, and lends it to nobody else', () => {
    const file = new Group().add(block('wall', [1, 1, 1], [0, 0, 0]), block('Roof_OwnerTint.001', [1, 1, 1], [0, 1, 0]))
    const [red, blue] = ['#c9332b', '#2469b3'].map((color) => fitted(file.clone(), [1, 1, 1], color)!)
    expect(paintsOf(red)).toEqual({ wall: '#ffffff', 'Roof_OwnerTint.001': '#c9332b' })
    expect(paintsOf(blue)['Roof_OwnerTint.001']).toBe('#2469b3')
    expect(paintsOf(file)['Roof_OwnerTint.001']).toBe('#ffffff')
  })

  it('counts as missing when there is nothing in it', () => {
    expect(fitted(new Group(), [1, 1, 1], '#ffffff')).toBeNull()
  })
})

describe('the files in public/models', () => {
  it('are loaded once each, and only those that are there', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error')
    server.files.set('models/cub.glb', new Group().add(block('wall', [2, 2, 2], [0, 0, 0])))
    server.files.set('models/pho.glb', new Error('not a model'))
    await Promise.all([loadModels(), loadModels()])
    expect(server.asked.sort()).toEqual(['models/cub.glb', 'models/pho.glb'])
    expect([await loadModel('robot'), await loadModel('pho')]).toEqual([null, null])
    // Only the broken one is worth a word, and none of them an error.
    expect([warn.mock.calls.length, error.mock.calls.length]).toEqual([1, 0])

    expect([modelOf('robot', [1, 1, 1], '#ffffff'), modelOf('pho', [1, 1, 1], '#ffffff')]).toEqual([null, null])
    const copies = [modelOf('cub', [1, 1, 1], '#ffffff')!, modelOf('cub', [1, 1, 1], '#ffffff')!]
    expect(copies[0]).not.toBe(copies[1])
    for (const copy of copies) expect(new Box3().setFromObject(copy).getSize(new Vector3()).y).toBeCloseTo(1)
  })
})
