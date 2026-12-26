import { Group, Matrix4, Mesh, type BufferAttribute, type Object3D } from 'three'
import { joined, Piece } from './kit'

/** What is on this layer can be clicked on, but is not drawn. */
export const UNSEEN = 1

/**
 * Many models that stand still, drawn in one go per paint. The models themselves stay where they are, only out of the
 * picture, and come back as soon as something is about to happen to one of them.
 */
export class StillLife {
  /** Belongs into the parent of the models. */
  readonly root = new Group()
  private readonly replaced: Mesh[] = []
  private isStale = true

  /** Takes the place of `models`, which have to be the same as before unless `forget` has been called. */
  show(models: Iterable<Object3D>): void {
    if (this.root.visible && !this.isStale) return
    if (this.isStale) this.join(models)
    this.root.visible = true
    for (const part of this.replaced) part.layers.set(UNSEEN)
  }

  /** Brings back the models. */
  hide(): void {
    this.root.visible = false
    for (const part of this.replaced) part.layers.set(0)
  }

  /** The models are no longer the same. To be told while they are there. */
  forget(): void {
    this.isStale = true
  }

  private join(models: Iterable<Object3D>): void {
    this.isStale = false
    for (const mesh of this.root.children as Mesh[]) mesh.geometry.dispose()
    this.root.clear()
    this.replaced.length = 0
    const groups = new Map<string, Mesh[]>()
    for (const model of models) {
      model.traverse((part) => {
        if (!(part instanceof Mesh) || !canJoin(part)) return
        const { material, castShadow, receiveShadow, geometry } = part
        const key = [material.uuid, castShadow, receiveShadow, ...Object.keys(geometry.attributes).sort()].join()
        groups.set(key, [...(groups.get(key) ?? []), part])
        this.replaced.push(part)
      })
    }
    this.root.parent!.updateWorldMatrix(true, true)
    const home = new Matrix4().copy(this.root.parent!.matrixWorld).invert()
    for (const parts of groups.values()) {
      const shapes = parts.map(({ geometry, matrixWorld }) => geometry.clone().applyMatrix4(home.clone().multiply(matrixWorld)))
      const [{ material, castShadow, receiveShadow }] = parts
      this.root.add(Object.assign(new Piece(joined(shapes), material as Piece['material']), { castShadow, receiveShadow }))
    }
  }
}

/** Models from files may keep their numbers in a form that cannot be moved and merged. They are drawn as they are. */
const canJoin = ({ geometry }: Mesh): boolean =>
  geometry.index !== null &&
  Object.values(geometry.attributes).every((values) => (values as BufferAttribute).isBufferAttribute && values.array instanceof Float32Array)
